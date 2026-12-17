import {
  apiFetch,
  apiFetchJson,
  isApiErrorStatus,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  AuditEventFilters,
  AuditEventsPage,
  AdminOrganizationListResponse,
  AdminOrganizationSegment,
  AdminOrganizationSortField,
  BetaFeatureListResponse,
  ChatApprovalPolicy,
  ChatApprovalPolicyResponse,
  DeltosSharingSettings,
  OrganizationBetaFeaturesResponse,
  OrganizationCreateRequest,
  OrganizationListResponse,
  OrganizationLocaleResponse,
  OrganizationLogoResponse,
  OrganizationResponse,
  OrganizationUpdateRequest,
  OverageUsageResponse,
} from './organizations.schemas';
import {
  adminOrganizationListResponseSchema,
  auditEventsPageSchema,
  betaFeatureListResponseSchema,
  chatApprovalPolicyResponseSchema,
  DEFAULT_CHAT_APPROVAL_POLICY,
  deltosSharingSettingsSchema,
  organizationBetaFeaturesRequestSchema,
  organizationBetaFeaturesResponseSchema,
  organizationCreateRequestSchema,
  organizationListResponseSchema,
  organizationLocaleResponseSchema,
  organizationLogoResponseSchema,
  organizationResponseSchema,
  organizationUpdateRequestSchema,
  overageUsageResponseSchema,
} from './organizations.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/organizations`;

const organizationUrl = (organizationId: string, path = '') =>
  withQuery(`${baseUrl}/${organizationId}${path}`, { organizationId });

export async function listOrganizations(
  context?: ApiContext,
): Promise<OrganizationListResponse> {
  return apiFetchJson(
    baseUrl,
    { method: 'GET' },
    { ctx: context, schema: organizationListResponseSchema },
  );
}

export async function listAdminOrganizations(
  options?: {
    page?: number;
    pageSize?: number;
    sortBy?: AdminOrganizationSortField;
    sortOrder?: 'asc' | 'desc';
    search?: string;
    status?: 'active' | 'deactivated';
    subscription?: string;
    betaFeature?: string;
    createdWithinDays?: number;
    segment?: AdminOrganizationSegment;
    kind?: 'business' | 'consumer';
  },
  context?: ApiContext,
): Promise<AdminOrganizationListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/admin`, {
      page: options?.page,
      page_size: options?.pageSize,
      sort_by: options?.sortBy,
      sort_order: options?.sortOrder,
      search: options?.search,
      status: options?.status,
      subscription: options?.subscription,
      beta_feature: options?.betaFeature,
      created_within_days: options?.createdWithinDays,
      segment: options?.segment,
      kind: options?.kind,
    }),
    { method: 'GET' },
    { ctx: context, schema: adminOrganizationListResponseSchema },
  );
}

/** Beta features a global admin can enable per organization. */
export async function listBetaFeatures(
  context?: ApiContext,
): Promise<BetaFeatureListResponse> {
  return apiFetchJson(
    `${baseUrl}/admin/beta-features`,
    { method: 'GET' },
    { ctx: context, schema: betaFeatureListResponseSchema },
  );
}

/** Replace the beta features enabled for one organization (global admin). */
export async function setOrganizationBetaFeatures(
  organizationId: string,
  betaFeatures: string[],
  context?: ApiContext,
): Promise<OrganizationBetaFeaturesResponse> {
  return apiFetchJson(
    `${baseUrl}/admin/${organizationId}/beta-features`,
    { method: 'PUT' },
    {
      ctx: context,
      body: { beta_features: betaFeatures },
      requestSchema: organizationBetaFeaturesRequestSchema,
      schema: organizationBetaFeaturesResponseSchema,
    },
  );
}

export async function createOrganization(
  payload: OrganizationCreateRequest,
  options?: { skipBilling?: boolean },
  context?: ApiContext,
): Promise<OrganizationResponse> {
  const headers: Record<string, string> = {};
  if (options?.skipBilling) {
    headers['x-yeos-skip-billing'] = 'true';
  }
  return apiFetchJson(
    baseUrl,
    { method: 'POST', headers },
    {
      ctx: context,
      body: payload,
      requestSchema: organizationCreateRequestSchema,
      schema: organizationResponseSchema,
    },
  );
}

export async function getOrganizationDefaultLocale(
  organizationId: string,
  context?: ApiContext,
): Promise<OrganizationLocaleResponse> {
  return apiFetchJson(
    organizationUrl(organizationId, '/default-locale'),
    { method: 'GET' },
    { ctx: context, schema: organizationLocaleResponseSchema },
  );
}

export async function updateOrganizationDefaultLocale(
  organizationId: string,
  locale: OrganizationLocaleResponse['locale'] | null,
  context?: ApiContext,
): Promise<OrganizationLocaleResponse> {
  return apiFetchJson(
    organizationUrl(organizationId, '/default-locale'),
    { method: 'PATCH' },
    {
      ctx: context,
      body: { locale },
      schema: organizationLocaleResponseSchema,
    },
  );
}

export async function updateOrganization(
  organizationId: string,
  payload: OrganizationUpdateRequest,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    organizationUrl(organizationId),
    { method: 'PUT' },
    {
      ctx: context,
      body: payload,
      requestSchema: organizationUpdateRequestSchema,
    },
  );
}

/**
 * Which actions yeos asks a person to approve during a chat. Readable by any
 * member; an API without the setting yet answers 404, read as the default.
 */
export async function getChatApprovalPolicy(
  organizationId: string,
  context?: ApiContext,
): Promise<ChatApprovalPolicy> {
  try {
    const response: ChatApprovalPolicyResponse = await apiFetchJson(
      organizationUrl(organizationId, '/chat-approval-policy'),
      { method: 'GET' },
      { ctx: context, schema: chatApprovalPolicyResponseSchema },
    );
    return response.chat_approval_policy;
  } catch (error) {
    if (isApiErrorStatus(error, 404)) return DEFAULT_CHAT_APPROVAL_POLICY;
    throw error;
  }
}

/**
 * Whether the organization allows public deltos links and external email
 * invitations. Readable by any member; admins change both with
 * `updateOrganization` (`deltos_public_links`, `deltos_external_email`).
 */
export async function getDeltosSharingSettings(
  organizationId: string,
  context?: ApiContext,
): Promise<DeltosSharingSettings> {
  return apiFetchJson(
    organizationUrl(organizationId, '/deltos-sharing'),
    { method: 'GET' },
    { ctx: context, schema: deltosSharingSettingsSchema },
  );
}

export async function getOverageUsage(
  organizationId: string,
  context?: ApiContext,
): Promise<OverageUsageResponse> {
  return apiFetchJson(
    organizationUrl(organizationId, '/overage-usage'),
    { method: 'GET' },
    { ctx: context, schema: overageUsageResponseSchema },
  );
}

export async function deleteOrganization(
  organizationId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    `${baseUrl}/${organizationId}`,
    { method: 'DELETE' },
    { ctx: context },
  );
}

/**
 * Build the URL an organization's logo is served from.
 *
 * The content hash is part of the path, so the bytes behind a given URL never
 * change and the response can be cached for a long time. A new logo produces a
 * new URL rather than requiring anything to be invalidated.
 */
export function organizationLogoUrl(
  organizationId: string,
  contentHash: string,
): string {
  return organizationUrl(organizationId, `/logo/${contentHash}.png`);
}

export async function uploadOrganizationLogo(
  organizationId: string,
  logo: Blob,
  context?: ApiContext,
): Promise<OrganizationLogoResponse> {
  const body = new FormData();
  body.append('logo', logo, 'logo.png');

  // No Content-Type header: fetch derives the multipart boundary from FormData,
  // and setting it manually would omit the boundary and break parsing.
  return apiFetchJson(
    organizationUrl(organizationId, '/logo'),
    { method: 'PUT', body },
    { ctx: context, schema: organizationLogoResponseSchema },
  );
}

export async function deleteOrganizationLogo(
  organizationId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    organizationUrl(organizationId, '/logo'),
    { method: 'DELETE' },
    { ctx: context },
  );
}

/** The organization's audit log, newest first. */
export async function listOrganizationAuditEvents(
  organizationId: string,
  options: { before?: string | null; limit?: number } & AuditEventFilters = {},
  context?: ApiContext,
): Promise<AuditEventsPage> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${organizationId}/audit-events`, {
      organizationId,
      before: options.before ?? undefined,
      limit: options.limit,
      actor: options.actor ?? undefined,
      area: options.area ?? undefined,
      kind: options.kind ?? undefined,
      since: options.since ?? undefined,
      until: options.until ?? undefined,
    }),
    { method: 'GET' },
    { ctx: context, schema: auditEventsPageSchema },
  );
}
