import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  integrationConnectResponseSchema,
  integrationConnectionListResponseSchema,
  type IntegrationConnectResponse,
  type IntegrationConnectionListResponse,
  type IntegrationProvider,
} from './integrations.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/integrations`;

export async function listIntegrationConnections(
  organizationId: string,
  context?: ApiContext,
): Promise<IntegrationConnectionListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/connections`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: integrationConnectionListResponseSchema },
  );
}

/** The provider's sign-in URL for the caller's own account. */
export async function startIntegrationConnection(
  provider: IntegrationProvider,
  organizationId: string,
  context?: ApiContext,
): Promise<IntegrationConnectResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${provider}/connect`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: integrationConnectResponseSchema },
  );
}

export async function disconnectIntegrationConnection(
  provider: IntegrationProvider,
  organizationId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/${provider}/disconnect`, { organizationId }),
    { method: 'POST' },
    { ctx: context },
  );
}
