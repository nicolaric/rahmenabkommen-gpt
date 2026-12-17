import {
  apiFetchJson,
  type ApiContext,
  withQuery,
} from '@yeos/data-access/shared';
import {
  researchPackCreateRequestSchema,
  researchPackListSchema,
  researchPackSchema,
  researchRunListSchema,
  researchRunSchema,
  researchSuggestionRequestSchema,
  researchSuggestionSchema,
  type ResearchPack,
  type ResearchPackCreateRequest,
  type ResearchPackList,
  type ResearchRun,
  type ResearchSuggestion,
  type ResearchSuggestionRequest,
} from './research.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/research`;

export const researchPacksQueryKey = (organizationId: string) =>
  ['research-packs', organizationId] as const;

export const researchPackQueryKey = (organizationId: string, packId: string) =>
  ['research-packs', organizationId, packId] as const;

export async function createResearchPack(
  organizationId: string,
  payload: ResearchPackCreateRequest,
  context?: ApiContext,
): Promise<ResearchPack> {
  return apiFetchJson(
    withQuery(`${baseUrl}/packs`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: researchPackCreateRequestSchema,
      schema: researchPackSchema,
    },
  );
}

export async function listResearchPacks(
  organizationId: string,
  workspaceId?: string,
  context?: ApiContext,
): Promise<ResearchPackList> {
  return apiFetchJson(
    withQuery(`${baseUrl}/packs`, {
      organizationId,
      workspace_id: workspaceId || undefined,
    }),
    { method: 'GET' },
    {
      ctx: context,
      schema: researchPackListSchema,
    },
  );
}

export async function getResearchPack(
  organizationId: string,
  packId: string,
  context?: ApiContext,
): Promise<ResearchPack> {
  return apiFetchJson(
    withQuery(`${baseUrl}/packs/${packId}`, { organizationId }),
    { method: 'GET' },
    {
      ctx: context,
      schema: researchPackSchema,
    },
  );
}

export async function listResearchRuns(
  organizationId: string,
  packId: string,
  context?: ApiContext,
): Promise<ResearchRun[]> {
  const response = await apiFetchJson<{ data: ResearchRun[]; count: number }>(
    withQuery(`${baseUrl}/packs/${packId}/runs`, { organizationId }),
    { method: 'GET' },
    {
      ctx: context,
      schema: researchRunListSchema,
    },
  );
  return response.data;
}

export async function retryResearchRun(
  organizationId: string,
  packId: string,
  runId: string,
  context?: ApiContext,
): Promise<ResearchRun> {
  return apiFetchJson(
    withQuery(`${baseUrl}/packs/${packId}/runs/${runId}/retry`, {
      organizationId,
    }),
    { method: 'POST' },
    {
      ctx: context,
      schema: researchRunSchema,
    },
  );
}

export async function suggestResearch(
  organizationId: string,
  payload: ResearchSuggestionRequest,
  context?: ApiContext,
): Promise<ResearchSuggestion> {
  return apiFetchJson(
    withQuery(`${baseUrl}/suggestions`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: researchSuggestionRequestSchema,
      schema: researchSuggestionSchema,
    },
  );
}
