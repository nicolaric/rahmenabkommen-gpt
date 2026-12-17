import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  ConnectedApp,
  AdminUserListResponse,
  AdminUserSegment,
  AdminUserSortField,
  MfaStatusResponse,
  UpdateProfileRequest,
  ProfileResponse,
} from './users.schemas';
import {
  connectedAppListSchema,
  adminUserListResponseSchema,
  mfaStatusResponseSchema,
  profileResponseSchema,
  updateProfileRequestSchema,
} from './users.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/users`;

export async function listAdminUsers(
  options?: {
    page?: number;
    pageSize?: number;
    organizationId?: string;
    sortBy?: AdminUserSortField;
    sortOrder?: 'asc' | 'desc';
    search?: string;
    state?: 'active' | 'inactive';
    signupSource?: string;
    joinedWithinDays?: number;
    segment?: AdminUserSegment;
  },
  context?: ApiContext,
): Promise<AdminUserListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/admin`, {
      page: options?.page,
      page_size: options?.pageSize,
      organization_id: options?.organizationId,
      sort_by: options?.sortBy,
      sort_order: options?.sortOrder,
      search: options?.search,
      state: options?.state,
      signup_source: options?.signupSource,
      joined_within_days: options?.joinedWithinDays,
      segment: options?.segment,
    }),
    { method: 'GET' },
    { ctx: context, schema: adminUserListResponseSchema },
  );
}

export async function getProfile(
  context?: ApiContext,
): Promise<ProfileResponse> {
  return apiFetchJson(
    `${baseUrl}/me/profile`,
    { method: 'GET' },
    { ctx: context, schema: profileResponseSchema },
  );
}

export async function updateProfile(
  payload: UpdateProfileRequest,
  context?: ApiContext,
): Promise<ProfileResponse> {
  return apiFetchJson(
    `${baseUrl}/me/profile`,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: updateProfileRequestSchema,
      schema: profileResponseSchema,
    },
  );
}

/**
 * Second factors the current user has set up, and whether the app should
 * suggest setting one up now.
 */
export async function getMfaStatus(
  context?: ApiContext,
): Promise<MfaStatusResponse> {
  return apiFetchJson(
    `${baseUrl}/me/mfa`,
    { method: 'GET' },
    { ctx: context, schema: mfaStatusResponseSchema },
  );
}

/**
 * Hide the two-factor setup suggestion for a while.
 */
export async function dismissMfaPrompt(context?: ApiContext): Promise<void> {
  await apiFetch(
    `${baseUrl}/me/mfa/prompt-dismissal`,
    { method: 'POST' },
    { ctx: context },
  );
}

/** The AI tools (MCP clients) the current member has connected. */
export async function getConnectedApps(
  context?: ApiContext,
): Promise<ConnectedApp[]> {
  const body = await apiFetchJson<{ apps: ConnectedApp[] }>(
    `${baseUrl}/me/connected-apps`,
    { method: 'GET' },
    { ctx: context, schema: connectedAppListSchema },
  );
  return body.apps;
}

/** Disconnect an AI tool: its refresh tokens stop working at once. */
export async function disconnectConnectedApp(
  clientId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/me/connected-apps`, { client_id: clientId }),
    { method: 'DELETE' },
    { ctx: context },
  );
}
