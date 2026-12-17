/**
 * Sharing a deltos (openspec yeos-deltos-sharing, D10): grants for people
 * (members or email addresses) and links (workspace, organization, public),
 * managed by the deltos's editors; and reading a shared deltos, by members
 * (`/deltos/{id}`) or by anyone with a link (`/shared-deltos/{token}`).
 */
import {
  apiFetch,
  apiFetchJson,
  withScope,
  type ApiContext,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import { z } from 'zod';

import { filenameFromDisposition, type DeltosExportFormat } from './deltos';

const apiUrl = import.meta.env.VITE_API_URL;
const conversationsUrl = `${apiUrl}/conversations`;
const deltosUrl = `${apiUrl}/deltos`;

export const deltosShareAudienceSchema = z.enum([
  'person',
  'workspace',
  'organization',
  'public',
]);
export type DeltosShareAudience = z.infer<typeof deltosShareAudienceSchema>;

/** The links a deltos has at most one of each. */
export const deltosLinkAudienceSchema = z.enum([
  'workspace',
  'organization',
  'public',
]);
export type DeltosLinkAudience = z.infer<typeof deltosLinkAudienceSchema>;

/** One grant: a person (member or email address) or a link. */
export const deltosShareSchema = z.object({
  id: z.string(),
  audience: deltosShareAudienceSchema,
  identity_id: z.string().nullish(),
  /** The member's name. */
  name: z.string().nullish(),
  /** The external person's address. */
  email: z.string().nullish(),
  /** The version shown; null: the newest. */
  pinned_version: z.number().nullish(),
  expires_at: z.string().nullish(),
  created_by: z.string().nullish(),
  created_at: z.string(),
  /**
   * Absolute link: the app page for members, workspace and organization;
   * the public page (`/d/{token}`) for public and external people.
   */
  url: z.string(),
});
export type DeltosShare = z.infer<typeof deltosShareSchema>;

export const deltosSharesSchema = z.object({
  /** Whether the caller may add and remove grants (editors only). */
  can_share: z.boolean(),
  /** What the organization allows. */
  allowed: z.object({
    public: z.boolean(),
    external_email: z.boolean(),
  }),
  shares: z.array(deltosShareSchema),
});
export type DeltosShares = z.infer<typeof deltosSharesSchema>;

export const deltosSharePersonSchema = z.union([
  z.object({ identity_id: z.string().min(1) }),
  z.object({ email: z.string().min(3).max(254) }),
]);
export type DeltosSharePerson = z.infer<typeof deltosSharePersonSchema>;

export const deltosShareCreateRequestSchema = z.object({
  people: z.array(deltosSharePersonSchema).max(50).optional(),
  /** Plain text, at most 500 characters. */
  message: z.string().max(500).nullish(),
  audiences: z.array(deltosLinkAudienceSchema).max(3).optional(),
  pinned_version: z.number().int().min(1).nullish(),
  expires_at: z.string().nullish(),
});
export type DeltosShareCreateRequest = z.infer<
  typeof deltosShareCreateRequestSchema
>;

/** Fields left out stay; `null` clears. */
export const deltosShareUpdateRequestSchema = z.object({
  pinned_version: z.number().int().min(1).nullish(),
  expires_at: z.string().nullish(),
});
export type DeltosShareUpdateRequest = z.infer<
  typeof deltosShareUpdateRequestSchema
>;

/**
 * A shared deltos as its reader sees it: one version, read-only. For an
 * external view (`external: true`), sources other than web pages carry only
 * `display_ref`, `internal: true` and `source` (the "interne Quelle" label in
 * the reader's language); a tool's picture keeps `source_provider:
 * 'tool_image'` and `image_storage_key` so its block can show it.
 */
export const sharedDeltosViewSchema = z.object({
  deltos_id: z.string(),
  kind: z.string(),
  title: z.string(),
  version: z.number(),
  body: z.string(),
  body_format: z.string(),
  citations: z.array(z.record(z.string(), z.any())).default([]),
  created_at: z.string(),
  shared_by: z.object({
    name: z.string().nullish(),
    organization: z.string().nullish(),
  }),
  external: z.boolean(),
  /** Set only when the reader may read the conversation ("Zum Chat"). */
  conversation_id: z.string().nullish(),
});
export type SharedDeltosView = z.infer<typeof sharedDeltosViewSchema>;

function sharesUrl(conversationId: string, deltosId: string): string {
  return `${conversationsUrl}/${conversationId}/deltos/${deltosId}/shares`;
}

/** Every grant of a deltos (for its editors) and what the organization allows. */
export async function listDeltosShares(
  conversationId: string,
  deltosId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<DeltosShares> {
  return apiFetchJson(
    withScope(sharesUrl(conversationId, deltosId), organizationId, options),
    {},
    { schema: deltosSharesSchema },
  );
}

/**
 * Add people and links; existing grants stay. New people get a mail. The API
 * answers 403 (not an editor, or forbidden by the organization), 422 (invalid
 * input) or 429 (daily invitation limit).
 */
export async function createDeltosShares(
  conversationId: string,
  deltosId: string,
  request: DeltosShareCreateRequest,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<DeltosShares> {
  return apiFetchJson(
    withScope(sharesUrl(conversationId, deltosId), organizationId, options),
    { method: 'POST' },
    {
      body: request,
      requestSchema: deltosShareCreateRequestSchema,
      schema: deltosSharesSchema,
    },
  );
}

/** Pin a version or set an expiry of one grant (`null` clears). */
export async function updateDeltosShare(
  conversationId: string,
  deltosId: string,
  shareId: string,
  update: DeltosShareUpdateRequest,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<DeltosShare> {
  return apiFetchJson(
    withScope(
      `${sharesUrl(conversationId, deltosId)}/${shareId}`,
      organizationId,
      options,
    ),
    { method: 'PATCH' },
    {
      body: update,
      requestSchema: deltosShareUpdateRequestSchema,
      schema: deltosShareSchema,
    },
  );
}

/** Remove a grant: its link stops at once and never works again. */
export async function deleteDeltosShare(
  conversationId: string,
  deltosId: string,
  shareId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withScope(
      `${sharesUrl(conversationId, deltosId)}/${shareId}`,
      organizationId,
      options,
    ),
    { method: 'DELETE' },
  );
}

/** A deltos shared with the signed-in member (404 when they may not read it). */
export async function getSharedDeltos(
  deltosId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
  context?: ApiContext,
): Promise<SharedDeltosView> {
  return apiFetchJson(
    withScope(`${deltosUrl}/${deltosId}`, organizationId, options),
    {},
    { ctx: context, schema: sharedDeltosViewSchema },
  );
}

/** A picture of a deltos shared with the member, by its `[Doc N]` ref. */
export function sharedDeltosImageUrl(
  deltosId: string,
  displayRef: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): string {
  return withScope(
    `${deltosUrl}/${deltosId}/images/${encodeURIComponent(displayRef)}`,
    organizationId,
    options,
  );
}

/** Where the member downloads the version they read as PDF or Word. */
export function sharedDeltosDownloadUrl(
  deltosId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
  format: DeltosExportFormat = 'pdf',
): string {
  return withScope(
    `${deltosUrl}/${deltosId}/download`,
    organizationId,
    options,
    { format },
  );
}

/** The file of the version the member reads, and its file name. */
export async function downloadSharedDeltos(
  deltosId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
  format: DeltosExportFormat = 'pdf',
): Promise<{ blob: Blob; filename: string }> {
  const response = await apiFetch(
    sharedDeltosDownloadUrl(deltosId, organizationId, options, format),
  );
  return {
    blob: await response.blob(),
    filename:
      filenameFromDisposition(response.headers.get('Content-Disposition')) ??
      `deltos.${format}`,
  };
}

/** A link token as the API accepts it (128 bits, URL-safe base64). */
export const SHARED_DELTOS_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * The unauthenticated API paths of a link, relative to the API's root
 * (e.g. `${process.env.EOS_API_URL}${paths.view}` on a server). Forward the
 * reader's address as `X-Yeos-Client-Ip` and their `Accept-Language`.
 */
export function publicSharedDeltosPaths(token: string): {
  view: string;
  image: (displayRef: string) => string;
  download: (format?: DeltosExportFormat) => string;
} {
  const base = `/v1/shared-deltos/${encodeURIComponent(token)}`;
  return {
    view: base,
    image: (displayRef) => `${base}/images/${encodeURIComponent(displayRef)}`,
    download: (format = 'pdf') => `${base}/download?format=${format}`,
  };
}
