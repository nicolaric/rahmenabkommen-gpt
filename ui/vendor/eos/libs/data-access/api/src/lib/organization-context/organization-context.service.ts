import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  organizationContextCreateRequestSchema,
  organizationContextEntrySchema,
  organizationContextListResponseSchema,
  organizationContextUpdateRequestSchema,
  type OrganizationContextCreateRequest,
  type OrganizationContextEntry,
  type OrganizationContextListOptions,
  type OrganizationContextListResponse,
  type OrganizationContextUpdateRequest,
} from './organization-context.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/organization-context`;

export const organizationContextQueryKeys = {
  all: (organizationId: string) =>
    ['organization-context', organizationId] as const,
  list: (organizationId: string, options?: OrganizationContextListOptions) =>
    [
      ...organizationContextQueryKeys.all(organizationId),
      'list',
      options ?? {},
    ] as const,
  detail: (organizationId: string, entryId: string) =>
    [
      ...organizationContextQueryKeys.all(organizationId),
      'detail',
      entryId,
    ] as const,
};

function buildListUrl(
  organizationId: string,
  options?: OrganizationContextListOptions,
): string {
  return withQuery(baseUrl, {
    organizationId,
    workspace_id: options?.workspaceId || undefined,
    kind: options?.kind || undefined,
    status: options?.status || undefined,
    search: options?.search || undefined,
  });
}

export async function listOrganizationContext(
  organizationId: string,
  options?: OrganizationContextListOptions,
  context?: ApiContext,
): Promise<OrganizationContextListResponse> {
  return apiFetchJson(
    buildListUrl(organizationId, options),
    { method: 'GET' },
    { ctx: context, schema: organizationContextListResponseSchema },
  );
}

export async function createOrganizationContextEntry(
  organizationId: string,
  payload: OrganizationContextCreateRequest,
  context?: ApiContext,
): Promise<OrganizationContextEntry> {
  const url = withQuery(`${baseUrl}`, { organizationId });
  return apiFetchJson(
    url,
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: organizationContextCreateRequestSchema,
      schema: organizationContextEntrySchema,
    },
  );
}

export async function updateOrganizationContextEntry(
  organizationId: string,
  entryId: string,
  payload: OrganizationContextUpdateRequest,
  context?: ApiContext,
): Promise<OrganizationContextEntry> {
  const url = withQuery(`${baseUrl}/${entryId}`, { organizationId });
  return apiFetchJson(
    url,
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: organizationContextUpdateRequestSchema,
      schema: organizationContextEntrySchema,
    },
  );
}

export async function archiveOrganizationContextEntry(
  organizationId: string,
  entryId: string,
  context?: ApiContext,
): Promise<OrganizationContextEntry> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${entryId}/archive`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: organizationContextEntrySchema },
  );
}

export async function restoreOrganizationContextEntry(
  organizationId: string,
  entryId: string,
  context?: ApiContext,
): Promise<OrganizationContextEntry> {
  return updateOrganizationContextEntry(
    organizationId,
    entryId,
    { status: 'active' },
    context,
  );
}
