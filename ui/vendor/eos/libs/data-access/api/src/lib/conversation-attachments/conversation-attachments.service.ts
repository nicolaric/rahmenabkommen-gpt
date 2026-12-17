import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import { conversationAttachmentListResponseSchema } from './conversation-attachments.schemas';
import type { ConversationAttachmentListResponse } from './conversation-attachments.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/conversation-attachments`;

/**
 * Upload files as draft attachments for the next question. They belong to
 * the uploader until they are sent with a message.
 */
export async function uploadConversationAttachments(
  files: File[],
  organizationId: string,
  options?: ApiContextOptions,
): Promise<ConversationAttachmentListResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file, file.name);
  }

  return apiFetchJson(
    withQuery(baseUrl, {
      organizationId,
      workspaceId: options?.workspaceId || undefined,
    }),
    { method: 'POST', body: formData },
    { schema: conversationAttachmentListResponseSchema },
  );
}

/** The current state of the given attachments the caller may see. */
export async function listConversationAttachments(
  ids: string[],
  organizationId: string,
  options?: ApiContextOptions,
): Promise<ConversationAttachmentListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, {
      organizationId,
      workspaceId: options?.workspaceId || undefined,
      ids,
    }),
    { method: 'GET' },
    { schema: conversationAttachmentListResponseSchema },
  );
}

/** Remove a draft attachment; sent attachments cannot be removed (409). */
export async function deleteConversationAttachment(
  attachmentId: string,
  organizationId: string,
  options?: ApiContextOptions,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/${attachmentId}`, {
      organizationId,
      workspaceId: options?.workspaceId || undefined,
    }),
    { method: 'DELETE' },
  );
}
