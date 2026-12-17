import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import {
  initiativeCreateRequestSchema,
  initiativeGenerationResponseSchema,
  initiativeListResponseSchema,
  initiativeSchema,
  initiativeUpdateRequestSchema,
  type Initiative,
  type InitiativeCreateRequest,
  type InitiativeGenerationResponse,
  type InitiativeListResponse,
  type InitiativeUpdateRequest,
} from './initiatives.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/initiatives`;

export const initiativesQueryKey = (
  organizationId: string,
  workspaceId?: string,
) => ['initiatives', organizationId, workspaceId] as const;

export const initiativeQueryKey = (
  organizationId: string,
  initiativeId: string,
) => ['initiative', organizationId, initiativeId] as const;

export async function generateInitiativeBrief(
  organizationId: string,
  goal: string,
  context?: ApiContext,
): Promise<InitiativeGenerationResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/generate`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: { goal },
      schema: initiativeGenerationResponseSchema,
    },
  );
}

export async function listInitiatives(
  organizationId: string,
  workspaceId?: string,
  context?: ApiContext,
): Promise<InitiativeListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId, workspace_id: workspaceId }),
    { method: 'GET' },
    { ctx: context, schema: initiativeListResponseSchema },
  );
}

export async function getInitiative(
  organizationId: string,
  initiativeId: string,
  context?: ApiContext,
): Promise<Initiative> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${initiativeId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: initiativeSchema },
  );
}

export async function createInitiative(
  organizationId: string,
  payload: InitiativeCreateRequest,
  context?: ApiContext,
): Promise<Initiative> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: initiativeCreateRequestSchema,
      schema: initiativeSchema,
    },
  );
}

export async function updateInitiative(
  organizationId: string,
  initiativeId: string,
  payload: InitiativeUpdateRequest,
  context?: ApiContext,
): Promise<Initiative> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${initiativeId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: initiativeUpdateRequestSchema,
      schema: initiativeSchema,
    },
  );
}
