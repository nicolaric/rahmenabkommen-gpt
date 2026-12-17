/**
 * deltos: lasting, versioned results of a conversation (written in lowercase,
 * singular and plural). A document deltos is a chat answer that stays beside
 * the chat; each version keeps the sources its markers name.
 */
import {
  apiFetch,
  apiFetchJson,
  withScope,
  type ApiContext,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import { z } from 'zod';

const apiUrl = import.meta.env.VITE_API_URL;
const baseUrl = `${apiUrl}/conversations`;

/** The card an answer keeps for a deltos it made or changed. */
export const messageDeltosSchema = z.object({
  deltos_id: z.string(),
  kind: z.string(),
  version: z.number(),
  title: z.string(),
  change_note: z.string().nullish(),
  /** The start of that version as plain text, for the card's preview. */
  excerpt: z.string().nullish(),
});
export type MessageDeltos = z.infer<typeof messageDeltosSchema>;

/**
 * A piece of a deltos while the model writes it, streamed with the answer:
 * the card shows at once and the panel shows the text as it grows. The last
 * piece is `done`, with the version made (none if the call failed). Never
 * saved.
 */
export const deltosDraftDeltaSchema = z.object({
  tool_call_id: z.string(),
  mode: z.enum(['create', 'edit']).optional(),
  kind: z.string().optional(),
  title: z.string().optional(),
  deltos_id: z.string().nullish(),
  body_delta: z.string().optional(),
  done: z.boolean().optional(),
  version: z.number().nullish(),
});
export type DeltosDraftDelta = z.infer<typeof deltosDraftDeltaSchema>;

/** A deltos the answer is writing, as far as it has come. */
export const deltosDraftSchema = z.object({
  tool_call_id: z.string(),
  mode: z.enum(['create', 'edit']),
  title: z.string().optional(),
  deltos_id: z.string().nullish(),
  body: z.string(),
  done: z.boolean().optional(),
  version: z.number().nullish(),
});
export type DeltosDraft = z.infer<typeof deltosDraftSchema>;

export const deltosVersionSummarySchema = z.object({
  version: z.number(),
  title: z.string(),
  change_note: z.string().nullish(),
  author_kind: z.enum(['agent', 'member']),
  author_identity_id: z.string().nullish(),
  created_at: z.string(),
});
export type DeltosVersionSummary = z.infer<typeof deltosVersionSummarySchema>;

export const deltosSummarySchema = z.object({
  deltos_id: z.string(),
  kind: z.string(),
  title: z.string(),
  current_version: z.number(),
  versions: z.array(deltosVersionSummarySchema),
});
export type DeltosSummary = z.infer<typeof deltosSummarySchema>;

export const deltosListResponseSchema = z.object({
  data: z.array(deltosSummarySchema),
});

export const deltosVersionSchema = z.object({
  deltos_id: z.string(),
  conversation_id: z.string(),
  kind: z.string(),
  body_format: z.string(),
  version: z.number(),
  current_version: z.number(),
  title: z.string(),
  body: z.string(),
  citations: z.array(z.record(z.string(), z.any())).default([]),
  change_note: z.string().nullish(),
  author_kind: z.enum(['agent', 'member']),
  author_identity_id: z.string().nullish(),
  created_at: z.string(),
});
export type DeltosVersion = z.infer<typeof deltosVersionSchema>;

export const deltosEditRequestSchema = z.object({
  base_version: z.number().int().min(1),
  title: z.string().max(200).nullish(),
  body: z.string(),
});
export type DeltosEditRequest = z.infer<typeof deltosEditRequestSchema>;

export const deltosEditResponseSchema = z.object({
  changed: z.boolean(),
  version: z.number(),
});
export type DeltosEditResponse = z.infer<typeof deltosEditResponseSchema>;

export const createdDeltosSchema = z.object({
  deltos_id: z.string(),
  kind: z.string(),
  title: z.string(),
  current_version: z.number(),
  updated_at: z.string(),
  conversation_id: z.string(),
  conversation_title: z.string().nullish(),
  /** Whether the deltos has a grant (people or links). */
  shared: z.boolean().default(false),
});
export type CreatedDeltos = z.infer<typeof createdDeltosSchema>;

export const createdDeltosListResponseSchema = z.object({
  data: z.array(createdDeltosSchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});
export type CreatedDeltosListResponse = z.infer<
  typeof createdDeltosListResponseSchema
>;

/** A conversation's deltos with their versions. */
export async function listDeltos(
  conversationId: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<DeltosSummary[]> {
  const response = await apiFetchJson<z.infer<typeof deltosListResponseSchema>>(
    withScope(`${baseUrl}/${conversationId}/deltos`, organizationId, options),
    {},
    { schema: deltosListResponseSchema },
  );
  return response.data;
}

/** One version's content and sources. */
export async function getDeltosVersion(
  conversationId: string,
  deltosId: string,
  version: number,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<DeltosVersion> {
  return apiFetchJson(
    withScope(
      `${baseUrl}/${conversationId}/deltos/${deltosId}/versions/${version}`,
      organizationId,
      options,
    ),
    {},
    { schema: deltosVersionSchema },
  );
}

/**
 * Save a member's edit as the next version. The API answers 409 when a newer
 * version was made after `base_version`.
 */
export async function saveDeltosEdit(
  conversationId: string,
  deltosId: string,
  edit: DeltosEditRequest,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<DeltosEditResponse> {
  return apiFetchJson(
    withScope(
      `${baseUrl}/${conversationId}/deltos/${deltosId}/versions`,
      organizationId,
      options,
    ),
    { method: 'POST' },
    {
      body: edit,
      requestSchema: deltosEditRequestSchema,
      schema: deltosEditResponseSchema,
    },
  );
}

/** A picture a version cites, served by the API. */
export function deltosImageUrl(
  conversationId: string,
  deltosId: string,
  version: number,
  displayRef: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): string {
  return withScope(
    `${baseUrl}/${conversationId}/deltos/${deltosId}/versions/${version}/images/${encodeURIComponent(displayRef)}`,
    organizationId,
    options,
  );
}

/** Where a version's PDF is downloaded (rendered on first request). */
export type DeltosExportFormat = 'pdf' | 'docx';

export function deltosPdfUrl(
  conversationId: string,
  deltosId: string,
  version: number,
  organizationId: string | undefined,
  options?: ApiContextOptions,
  format: DeltosExportFormat = 'pdf',
): string {
  return withScope(
    `${baseUrl}/${conversationId}/deltos/${deltosId}/versions/${version}/download`,
    organizationId,
    options,
    { format },
  );
}

/**
 * A version's PDF (or Word file, `format: 'docx'`) and its file name, e.g.
 * "Bericht (v2).pdf".
 */
export async function downloadDeltosPdf(
  conversationId: string,
  deltosId: string,
  version: number,
  organizationId: string | undefined,
  options?: ApiContextOptions,
  format: DeltosExportFormat = 'pdf',
): Promise<{ blob: Blob; filename: string }> {
  const response = await apiFetch(
    deltosPdfUrl(
      conversationId,
      deltosId,
      version,
      organizationId,
      options,
      format,
    ),
  );
  return {
    blob: await response.blob(),
    filename:
      filenameFromDisposition(response.headers.get('Content-Disposition')) ??
      `deltos (v${version}).${format}`,
  };
}

/** The `filename*=UTF-8''…` (or plain `filename=`) of a download. */
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      return null;
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1].trim() : null;
}

/** The deltos of the scope's conversations, most recently changed first. */
export async function listCreatedDeltos(
  organizationId: string,
  options?: ApiContextOptions,
  page: { q?: string; limit?: number; offset?: number } = {},
  context?: ApiContext,
): Promise<CreatedDeltosListResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/deltos`, organizationId, options, {
      q: page.q || undefined,
      limit: page.limit,
      offset: page.offset,
    }),
    {},
    { ctx: context, schema: createdDeltosListResponseSchema },
  );
}
