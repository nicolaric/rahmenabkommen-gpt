import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  conversationSignalSchema,
  initiativeDraftSchema,
  initiativeDraftUpdateRequestSchema,
  type ConversationSignal,
  type InitiativeDraft,
  type InitiativeDraftUpdateRequest,
} from './learning.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/learning`;

/** Initiative drafts the Brain asks a reviewer to approve or dismiss. */
export const brainInitiativeDraftsQueryKey = (
  organizationId: string,
  workspaceId?: string,
) => ['brain-initiative-drafts', organizationId, workspaceId] as const;

export async function listBrainAttentionInitiativeDrafts(
  organizationId: string,
  workspaceId?: string,
  context?: ApiContext,
): Promise<InitiativeDraft[]> {
  return apiFetchJson(
    withQuery(`${baseUrl}/initiative-drafts/attention`, {
      organizationId,
      workspace_id: workspaceId,
    }),
    { method: 'GET' },
    { ctx: context, schema: initiativeDraftSchema.array() },
  );
}

export async function getInitiativeDraft(
  organizationId: string,
  draftId: string,
  context?: ApiContext,
): Promise<InitiativeDraft> {
  return apiFetchJson(
    withQuery(`${baseUrl}/initiative-drafts/${draftId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: initiativeDraftSchema },
  );
}

export async function updateInitiativeDraft(
  organizationId: string,
  draftId: string,
  payload: InitiativeDraftUpdateRequest,
  context?: ApiContext,
): Promise<InitiativeDraft> {
  const url = withQuery(`${baseUrl}/initiative-drafts/${draftId}`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: initiativeDraftUpdateRequestSchema,
      schema: initiativeDraftSchema,
    },
  );
}

export async function approveInitiativeDraft(
  organizationId: string,
  draftId: string,
  context?: ApiContext,
): Promise<InitiativeDraft> {
  return apiFetchJson(
    withQuery(`${baseUrl}/initiative-drafts/${draftId}/approve`, {
      organizationId,
    }),
    { method: 'POST' },
    { ctx: context, schema: initiativeDraftSchema },
  );
}

export async function dismissInitiativeDraft(
  organizationId: string,
  draftId: string,
  context?: ApiContext,
): Promise<InitiativeDraft> {
  return apiFetchJson(
    withQuery(`${baseUrl}/initiative-drafts/${draftId}/dismiss`, {
      organizationId,
    }),
    { method: 'POST' },
    { ctx: context, schema: initiativeDraftSchema },
  );
}

export async function dismissConversationSignal(
  organizationId: string,
  signalId: string,
  context?: ApiContext,
): Promise<ConversationSignal> {
  const url = withQuery(`${baseUrl}/signals/${signalId}/dismiss`, {
    organizationId,
  });
  return apiFetchJson(
    url,
    { method: 'POST' },
    { ctx: context, schema: conversationSignalSchema },
  );
}
