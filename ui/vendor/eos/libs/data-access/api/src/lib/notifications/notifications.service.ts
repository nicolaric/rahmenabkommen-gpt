import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  MarkAllReadResponse,
  NotificationListResponse,
  UnreadCountResponse,
} from './notifications.schemas';
import {
  markAllReadResponseSchema,
  notificationListResponseSchema,
  unreadCountResponseSchema,
} from './notifications.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/notifications`;

export async function listNotifications(
  params: { limit?: number; offset?: number } = {},
  context?: ApiContext,
): Promise<NotificationListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { limit: params.limit, offset: params.offset }),
    { method: 'GET' },
    { ctx: context, schema: notificationListResponseSchema },
  );
}

export async function getUnreadNotificationCount(
  context?: ApiContext,
): Promise<UnreadCountResponse> {
  return apiFetchJson(
    `${baseUrl}/unread-count`,
    { method: 'GET' },
    { ctx: context, schema: unreadCountResponseSchema },
  );
}

export async function markNotificationRead(
  notificationId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    `${baseUrl}/${notificationId}/read`,
    { method: 'POST' },
    { ctx: context },
  );
}

export async function markAllNotificationsRead(
  context?: ApiContext,
): Promise<MarkAllReadResponse> {
  return apiFetchJson(
    `${baseUrl}/read-all`,
    { method: 'POST' },
    { ctx: context, schema: markAllReadResponseSchema },
  );
}
