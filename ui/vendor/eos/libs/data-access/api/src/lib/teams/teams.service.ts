import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  TeamsLinkCodeRequest,
  TeamsLinkCodeResponse,
} from './teams.schemas';
import {
  teamsLinkCodeRequestSchema,
  teamsLinkCodeResponseSchema,
} from './teams.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/teams`;

export async function createTeamsLinkCode(
  organizationId: string,
  payload: TeamsLinkCodeRequest,
  context?: ApiContext,
): Promise<TeamsLinkCodeResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/link-codes`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: teamsLinkCodeRequestSchema,
      schema: teamsLinkCodeResponseSchema,
    },
  );
}
