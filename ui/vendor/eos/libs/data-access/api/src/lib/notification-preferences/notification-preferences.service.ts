import { apiFetchJson, type ApiContext } from '@yeos/data-access/shared';
import type {
  NotificationPreferencesResponse,
  UpdateNotificationPreferencesRequest,
} from './notification-preferences.schemas';
import {
  notificationPreferencesResponseSchema,
  updateNotificationPreferencesRequestSchema,
} from './notification-preferences.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/users/me/notification-preferences`;

export async function getNotificationPreferences(
  context?: ApiContext,
): Promise<NotificationPreferencesResponse> {
  return apiFetchJson(
    baseUrl,
    { method: 'GET' },
    { ctx: context, schema: notificationPreferencesResponseSchema },
  );
}

export async function updateNotificationPreferences(
  payload: UpdateNotificationPreferencesRequest,
  context?: ApiContext,
): Promise<NotificationPreferencesResponse> {
  return apiFetchJson(
    baseUrl,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: updateNotificationPreferencesRequestSchema,
      schema: notificationPreferencesResponseSchema,
    },
  );
}
