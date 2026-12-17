import { z } from 'zod';

/**
 * Who a request is sent for. Browser calls pass nothing (the session cookie
 * travels with `credentials: 'include'`); server calls pass the incoming
 * request or its cookie header.
 */
export type ApiContext = {
  request?: Request;
  cookie?: string;
};

/** The workspace a call is scoped to, next to its organization. */
export type ApiContextOptions = {
  workspaceId?: string;
};

export type ApiRequestOptions = {
  ctx?: ApiContext;
  /**
   * JSON body. With `requestSchema` it is parsed first and the parsed data is
   * sent: trims and defaults apply and keys the schema lacks are dropped.
   */
  body?: unknown;
  requestSchema?: z.ZodTypeAny;
};

export type ApiJsonOptions = ApiRequestOptions & {
  /** Response schema; a mismatch is logged, not thrown. */
  schema?: z.ZodTypeAny;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function normalizeDetail(detail: unknown): string | null {
  if (typeof detail === 'string') {
    return detail.trim() ? detail : null;
  }

  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (isRecord(item) && typeof item['msg'] === 'string')
          return item['msg'];
        return null;
      })
      .filter((item): item is string => Boolean(item));
    return parts.length ? parts.join(', ') : null;
  }

  if (isRecord(detail) && typeof detail['message'] === 'string') {
    return detail['message'];
  }

  if (isRecord(detail) && 'detail' in detail) {
    return normalizeDetail(detail['detail']);
  }

  return null;
}

/**
 * The readable message of a JSON error payload. FastAPI sends `detail` as a
 * string, a list of validation issues (`[{ msg }]`) or an object with
 * `message`; some endpoints send `message` or `error` at the top level.
 */
function payloadDetail(data: unknown): string | null {
  if (!isRecord(data)) return null;
  return (
    normalizeDetail(data['detail']) ??
    normalizeDetail(data['message']) ??
    normalizeDetail(data['error'])
  );
}

/**
 * A non-OK API response. `data` is the parsed body (JSON, else its text);
 * `detail` is the readable message of a JSON body, if it has one.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly detail: string | null;
  readonly data: unknown;

  constructor(status: number, data: unknown) {
    const detail = payloadDetail(data);
    super(detail ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.data = data;
  }

  static async fromResponse(response: Response): Promise<ApiError> {
    const text = await response.text().catch(() => '');
    let data: unknown = text || null;
    try {
      data = JSON.parse(text);
    } catch {
      // Not JSON: keep the text.
    }
    return new ApiError(response.status, data);
  }
}

export function getApiErrorStatus(error: unknown): number | undefined {
  return error instanceof ApiError ? error.status : undefined;
}

export function isApiErrorStatus(error: unknown, status: number): boolean {
  return getApiErrorStatus(error) === status;
}

/** The API's explanation of a failure, else `fallback`. */
export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.detail ?? fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

/** Appends the defined params to `url`; arrays repeat the key. */
export function withQuery(
  url: string,
  params: Record<
    string,
    string | number | boolean | readonly string[] | null | undefined
  >,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else {
      query.set(key, String(value));
    }
  }
  const search = query.toString();
  if (!search) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${search}`;
}

/**
 * `url` scoped to an organization and, when set, a workspace, plus `params`.
 * `organizationId` is left out where the app's proxy pins the organization.
 */
export function withScope(
  url: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
  params: Parameters<typeof withQuery>[1] = {},
): string {
  return withQuery(url, {
    organizationId,
    workspaceId: options?.workspaceId || undefined,
    ...params,
  });
}

function resolveServerApiUrl(url: string, ctx?: ApiContext): string {
  if (!ctx?.request && !ctx?.cookie) {
    return url;
  }

  const publicApiUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, '');
  if (!publicApiUrl || !url.startsWith(publicApiUrl)) {
    return url;
  }

  // SSR and server actions must bypass the public ingress. The in-cluster
  // app-ui proxy preserves the session-cookie-to-Bearer-token exchange used
  // by browser API calls. EOS_API_SERVER_URL should point at that proxy.
  const serverApiUrl =
    typeof process !== 'undefined'
      ? process.env['EOS_API_SERVER_URL']
      : undefined;

  if (!serverApiUrl) {
    return url;
  }

  return `${serverApiUrl}${url.slice(publicApiUrl.length)}`;
}

function buildInit(
  url: string,
  init: RequestInit,
  options: ApiRequestOptions,
): RequestInit {
  const { ctx, body, requestSchema } = options;
  const headers = new Headers(init.headers ?? {});
  const hasServerContext = Boolean(ctx?.request || ctx?.cookie);
  const cookie = ctx?.cookie ?? ctx?.request?.headers.get('Cookie') ?? '';

  if (hasServerContext && !cookie) {
    throw new Error('Missing Cookie for server request context');
  }
  if (cookie) {
    headers.set('Cookie', cookie);
  }

  let requestBody = init.body;
  // Send what the schema parsed: trims, defaults and dropped unknown keys
  // apply to the request, not only to the check.
  const payload = requestSchema
    ? validateRequestSchema(requestSchema, body, url)
    : body;
  if (payload !== undefined) {
    requestBody = JSON.stringify(payload);
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  }

  return {
    ...init,
    body: requestBody,
    headers,
    credentials: cookie ? init.credentials : (init.credentials ?? 'include'),
  };
}

/**
 * Sends a request and returns the response for OK statuses (streams, blobs,
 * downloads, empty bodies). Throws `ApiError` for any other status.
 */
export async function apiFetch(
  url: string,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<Response> {
  const response = await fetch(
    resolveServerApiUrl(url, options.ctx),
    buildInit(url, init, options),
  );
  if (!response.ok) {
    throw await ApiError.fromResponse(response);
  }
  return response;
}

/**
 * A file the API serves (downloads, generated attachments, previews) as a
 * blob, sent with the session like every other call.
 */
export async function apiFetchBlob(
  url: string,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<Blob> {
  const response = await apiFetch(url, init, options);
  return response.blob();
}

/** `apiFetch` that parses the JSON response, checked against `schema`. */
export async function apiFetchJson<T>(
  url: string,
  init: RequestInit = {},
  options: ApiJsonOptions = {},
): Promise<T> {
  const response = await apiFetch(url, init, options);
  const data = (await response.json()) as unknown;
  if (options.schema) {
    return validateResponseSchema(options.schema, data, url) as T;
  }
  return data as T;
}

function validateRequestSchema(
  schema: z.ZodTypeAny,
  data: unknown,
  url: string,
): unknown {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  const summary = result.error.issues
    .map((issue) => {
      const path = issue.path.join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');

  const error = new Error(
    summary
      ? `Request schema mismatch (${summary})`
      : 'Request schema mismatch',
  ) as Error & { issues?: z.ZodIssue[]; url?: string };
  error.issues = result.error.issues;
  error.url = url;
  throw error;
}

/**
 * `data` checked against `schema`: the parsed data, or on a mismatch `data`
 * as it is after logging the issues. For responses not read by
 * `apiFetchJson` (uploads with progress).
 */
export function checkResponse<S extends z.ZodTypeAny>(
  schema: S,
  data: unknown,
  url: string,
): z.output<S> {
  return validateResponseSchema(schema, data, url) as z.output<S>;
}

function validateResponseSchema(
  schema: z.ZodTypeAny,
  data: unknown,
  url: string,
): unknown {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }

  console.warn('Response schema mismatch', {
    url,
    issues: result.error.issues,
    data,
  });
  return data;
}
