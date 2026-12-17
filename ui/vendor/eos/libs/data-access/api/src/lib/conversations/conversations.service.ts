import { z } from 'zod';
import {
  apiFetch,
  apiFetchJson,
  withScope,
  type ApiContext,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import {
  conversationDeleteResponseSchema,
  conversationDocumentContextSchema,
  conversationListResponseSchema,
  conversationCancelResponseSchema,
  conversationResponseSchema,
  conversationTaskActionRequestSchema,
  conversationTaskActionResponseSchema,
  conversationTaskListResponseSchema,
  conversationUpdateResponseSchema,
  createdDocumentListResponseSchema,
  createdDocumentSchema,
  groupCandidateListResponseSchema,
  groupConversationCreateResponseSchema,
  messageRatingRequestSchema,
  organizationWelcomeInitializationResponseSchema,
} from './conversations.schemas';
import { createdDeltosSchema } from './deltos';
import type {
  ConversationCancelResponse,
  ConversationDeleteResponse,
  ConversationDocumentContext,
  ConversationListResponse,
  ConversationResponse,
  ConversationTaskAction,
  ConversationTaskActionResponse,
  ConversationTaskListResponse,
  ConversationUpdateResponse,
  CreatedDocumentListResponse,
  GroupCandidateListResponse,
  GroupConversationCreateResponse,
  MessageRatingRequest,
  OrganizationWelcomeInitializationResponse,
} from './conversations.schemas';

const apiUrl = import.meta.env.VITE_API_URL;
const baseUrl = `${apiUrl}/conversations`;

export async function initializeOrganizationWelcome(
  organizationId: string,
): Promise<OrganizationWelcomeInitializationResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/welcome`, organizationId),
    { method: 'POST' },
    { schema: organizationWelcomeInitializationResponseSchema },
  );
}

export async function cancelConversationRequest(
  requestId: string,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<ConversationCancelResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/cancel/${requestId}`, organizationId, options),
    { method: 'POST' },
    { schema: conversationCancelResponseSchema },
  );
}

/** A page of the conversation list, optionally matching a search query. */
export type ConversationListPage = {
  q?: string;
  limit?: number;
  offset?: number;
};

export async function listConversationsClient(
  organizationId: string,
  options?: ApiContextOptions,
  page: ConversationListPage = {},
): Promise<ConversationListResponse> {
  return apiFetchJson(
    withScope(baseUrl, organizationId, options, {
      q: page.q || undefined,
      limit: page.limit,
      offset: page.offset,
    }),
    { method: 'GET' },
    { schema: conversationListResponseSchema },
  );
}

/** People of the current scope who can be added to a group conversation. */
export async function listGroupCandidatesClient(
  organizationId: string,
  options?: ApiContextOptions,
): Promise<GroupCandidateListResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/people`, organizationId, options),
    {},
    { schema: groupCandidateListResponseSchema },
  );
}

/** Start a group conversation with members of the same scope. */
export async function createGroupConversationClient(
  organizationId: string,
  group: { memberIdentityIds: string[]; title?: string },
  options?: ApiContextOptions,
): Promise<GroupConversationCreateResponse> {
  return apiFetchJson(
    withScope(baseUrl, organizationId, options),
    { method: 'POST' },
    {
      body: {
        member_identity_ids: group.memberIdentityIds,
        title: group.title,
      },
      schema: groupConversationCreateResponseSchema,
    },
  );
}

/** Rename and/or pin one of the user's conversations. */
export async function updateConversationClient(
  conversationId: string,
  organizationId: string,
  changes: { title?: string; pinned?: boolean },
  options?: ApiContextOptions,
): Promise<ConversationUpdateResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/${conversationId}`, organizationId, options),
    { method: 'PATCH' },
    { body: changes, schema: conversationUpdateResponseSchema },
  );
}

export async function getConversation(
  id: string,
  organizationId: string,
  options?: ApiContextOptions,
  context?: ApiContext,
): Promise<ConversationResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/${id}`, organizationId, options),
    { method: 'GET' },
    { ctx: context, schema: conversationResponseSchema },
  );
}

/** The yeos tasks of a conversation (its own task, or tasks set up from it). */
export async function listConversationTasks(
  conversationId: string,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<ConversationTaskListResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/${conversationId}/tasks`, organizationId, options),
    { method: 'GET' },
    { schema: conversationTaskListResponseSchema },
  );
}

/** Pause, resume, cancel or run now a yeos task of the conversation. */
export async function actOnConversationTask(
  conversationId: string,
  taskId: string,
  action: ConversationTaskAction,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<ConversationTaskActionResponse> {
  return apiFetchJson(
    withScope(
      `${baseUrl}/${conversationId}/tasks/${taskId}/actions`,
      organizationId,
      options,
    ),
    { method: 'POST' },
    {
      body: { action },
      requestSchema: conversationTaskActionRequestSchema,
      schema: conversationTaskActionResponseSchema,
    },
  );
}

export async function updateConversationDocumentContext(
  conversationId: string,
  organizationId: string,
  context: ConversationDocumentContext | null,
  options?: ApiContextOptions,
): Promise<ConversationDocumentContext> {
  return apiFetchJson(
    withScope(
      `${baseUrl}/${conversationId}/document-context`,
      organizationId,
      options,
    ),
    { method: 'PATCH' },
    { body: { context }, schema: conversationDocumentContextSchema },
  );
}

export async function deleteConversation(
  id: string,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<ConversationDeleteResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/${id}`, organizationId, options),
    { method: 'DELETE' },
    { schema: conversationDeleteResponseSchema },
  );
}

/** Thumbs up or down on an answer, with optional words on what was wrong. */
export async function rateMessage(
  messageId: string,
  rating: MessageRatingRequest,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withScope(
      `${baseUrl}/messages/${messageId}/rating`,
      organizationId,
      options,
    ),
    { method: 'POST' },
    { body: rating, requestSchema: messageRatingRequestSchema },
  );
}

/** A picture from a web page an answer cites, fetched through the API. */
export function citedWebImageUrl(
  messageId: string,
  displayRef: string,
  organizationId: string | undefined,
  options?: ApiContextOptions,
): string {
  return withScope(
    `${baseUrl}/messages/${messageId}/images`,
    organizationId,
    options,
    { ref: displayRef },
  );
}

/**
 * Where a file an answer generated downloads. The API sends a path (or, for
 * older answers, a full URL) that may already carry the scope.
 */
export function generatedAttachmentUrl(
  downloadPath: string,
  organizationId?: string,
  options?: ApiContextOptions,
): string {
  const origin =
    typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  // `apiUrl` may be a path on this origin (chat-ui's `/api/proxy`), which
  // only resolves against the page's origin.
  const base = apiUrl || origin;
  const url = new URL(
    downloadPath.startsWith('http')
      ? downloadPath
      : `${base.replace(/\/$/, '')}/${downloadPath.replace(/^\//, '')}`,
    origin,
  );
  if (organizationId && !url.searchParams.has('organizationId')) {
    url.searchParams.set('organizationId', organizationId);
  }
  if (options?.workspaceId && !url.searchParams.has('workspaceId')) {
    url.searchParams.set('workspaceId', options.workspaceId);
  }
  return url.toString();
}

/** The documents yeos made in the scope's conversations, newest first. */
export async function listCreatedDocuments(
  organizationId: string,
  options?: ApiContextOptions,
  page: ConversationListPage = {},
  context?: ApiContext,
): Promise<CreatedDocumentListResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/artifacts`, organizationId, options, {
      q: page.q || undefined,
      limit: page.limit,
      offset: page.offset,
    }),
    {},
    { ctx: context, schema: createdDocumentListResponseSchema },
  );
}

/** One entry of the created documents list: a deltos or a file. */
export const createdItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('deltos'),
    at: z.string(),
    deltos: createdDeltosSchema,
  }),
  z.object({
    kind: z.literal('file'),
    at: z.string(),
    file: createdDocumentSchema,
  }),
]);
export type CreatedItem = z.infer<typeof createdItemSchema>;

export const createdItemListResponseSchema = z.object({
  data: z.array(createdItemSchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});
export type CreatedItemListResponse = z.infer<
  typeof createdItemListResponseSchema
>;

/**
 * The deltos and files yeos made in the scope's conversations, newest first:
 * a deltos by its last change, a file by when it was made.
 */
export async function listCreatedItems(
  organizationId: string,
  options?: ApiContextOptions,
  page: ConversationListPage = {},
  context?: ApiContext,
): Promise<CreatedItemListResponse> {
  return apiFetchJson(
    withScope(`${baseUrl}/created`, organizationId, options, {
      q: page.q || undefined,
      limit: page.limit,
      offset: page.offset,
    }),
    {},
    { ctx: context, schema: createdItemListResponseSchema },
  );
}

/**
 * Copies a file an answer generated into the organization's documents. Only
 * organization admins may; identical content already in the documents is
 * refused with 409.
 */
export async function saveGeneratedAttachmentToDocuments(
  downloadPath: string,
  organizationId?: string,
  options?: ApiContextOptions,
): Promise<void> {
  const url = new URL(
    generatedAttachmentUrl(downloadPath, organizationId, options),
  );
  // The artifact's documents endpoint sits next to its download endpoint.
  url.pathname = url.pathname.replace(/\/download$/, '/documents');
  await apiFetch(url.toString(), { method: 'POST' });
}
