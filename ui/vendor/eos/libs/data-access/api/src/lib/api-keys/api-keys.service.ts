import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  ApiKeyCreateRequest,
  ApiKeyCreateResponse,
  ApiKeyListResponse,
  ApiKey,
  OrganizationApiKeyListResponse,
} from './api-keys.schemas';
import {
  apiKeyCreateRequestSchema,
  apiKeyCreateResponseSchema,
  apiKeyListResponseSchema,
  apiKeySchema,
  organizationApiKeyListResponseSchema,
} from './api-keys.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/api-keys`;

export async function listApiKeys(
  organizationId: string,
  context?: ApiContext,
): Promise<ApiKeyListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: apiKeyListResponseSchema },
  );
}

export async function createApiKey(
  organizationId: string,
  payload: ApiKeyCreateRequest,
  context?: ApiContext,
): Promise<ApiKeyCreateResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: apiKeyCreateRequestSchema,
      schema: apiKeyCreateResponseSchema,
    },
  );
}

export async function revokeApiKey(
  organizationId: string,
  apiKeyId: string,
  context?: ApiContext,
): Promise<ApiKey> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${apiKeyId}`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context, schema: apiKeySchema },
  );
}

/** Every API key of the organization with its owner. Organization admins only. */
export async function listOrganizationApiKeys(
  organizationId: string,
  context?: ApiContext,
): Promise<OrganizationApiKeyListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/organization`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: organizationApiKeyListResponseSchema },
  );
}

/** Revokes any member's key. Organization admins only. */
export async function revokeOrganizationApiKey(
  organizationId: string,
  apiKeyId: string,
  context?: ApiContext,
): Promise<ApiKey> {
  return apiFetchJson(
    withQuery(`${baseUrl}/organization/${apiKeyId}`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context, schema: apiKeySchema },
  );
}
