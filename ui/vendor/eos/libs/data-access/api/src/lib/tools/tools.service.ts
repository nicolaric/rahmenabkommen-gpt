import {
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  ToolsConfigResponse,
  ToolsConfigUpdateRequest,
} from './tools.schemas';
import {
  toolsConfigResponseSchema,
  toolsConfigUpdateRequestSchema,
} from './tools.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/tools`;

export async function getToolsConfig(
  organizationId: string,
  context?: ApiContext,
): Promise<ToolsConfigResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: toolsConfigResponseSchema },
  );
}

export async function updateToolsConfig(
  organizationId: string,
  payload: ToolsConfigUpdateRequest,
  context?: ApiContext,
): Promise<ToolsConfigResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: toolsConfigUpdateRequestSchema,
      schema: toolsConfigResponseSchema,
    },
  );
}
