import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  AgentListResponse,
  AvailableAgentListResponse,
  AgentResponse,
  AgentCreateRequest,
  AgentUpdateRequest,
  AgentDeleteResponse,
  AgentSystemPromptImproveRequest,
  AgentSystemPromptImproveResponse,
  AgentSystemPromptPreviewRequest,
  AgentSystemPromptPreviewResponse,
  AgentDuplicateRequest,
  AgentExportDocument,
  AgentImportResponse,
} from './agents.schemas';
import {
  agentListResponseSchema,
  availableAgentListResponseSchema,
  agentResponseSchema,
  agentCreateRequestSchema,
  agentUpdateRequestSchema,
  agentDeleteResponseSchema,
  agentSystemPromptImproveRequestSchema,
  agentSystemPromptImproveResponseSchema,
  agentSystemPromptPreviewRequestSchema,
  agentSystemPromptPreviewResponseSchema,
  agentDuplicateRequestSchema,
  agentExportDocumentSchema,
  agentImportResponseSchema,
} from './agents.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/agents`;

export async function listAgents(
  organizationId: string,
  context?: ApiContext,
): Promise<AgentListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: agentListResponseSchema },
  );
}

/**
 * The agents the caller can address in a chat. Unlike `listAgents`, this also
 * works for guests and carries no agent configuration.
 */
export async function listAvailableAgents(
  organizationId: string,
  context?: ApiContext,
): Promise<AvailableAgentListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/available`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: availableAgentListResponseSchema },
  );
}

export async function getAgent(
  organizationId: string,
  agentId: string,
  context?: ApiContext,
): Promise<AgentResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${agentId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: agentResponseSchema },
  );
}

export async function createAgent(
  organizationId: string,
  payload: AgentCreateRequest,
  context?: ApiContext,
): Promise<AgentResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: agentCreateRequestSchema,
      schema: agentResponseSchema,
    },
  );
}

export async function updateAgent(
  organizationId: string,
  agentId: string,
  payload: AgentUpdateRequest,
  context?: ApiContext,
): Promise<AgentResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${agentId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      body: payload,
      requestSchema: agentUpdateRequestSchema,
      schema: agentResponseSchema,
    },
  );
}

export async function deleteAgent(
  organizationId: string,
  agentId: string,
  context?: ApiContext,
): Promise<AgentDeleteResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${agentId}`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context, schema: agentDeleteResponseSchema },
  );
}

/** Copies an agent's configuration into a new, inactive agent. */
export async function duplicateAgent(
  organizationId: string,
  agentId: string,
  payload: AgentDuplicateRequest = {},
  context?: ApiContext,
): Promise<AgentResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${agentId}/duplicate`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: agentDuplicateRequestSchema,
      schema: agentResponseSchema,
    },
  );
}

/** Fetches the portable `yeos.agent` export of an agent. */
export async function exportAgent(
  organizationId: string,
  agentId: string,
  context?: ApiContext,
): Promise<AgentExportDocument> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${agentId}/export`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: agentExportDocumentSchema },
  );
}

/**
 * Imports an agent export. With `dryRun`, the API only maps tools and returns
 * the warnings, without creating the agent.
 */
export async function importAgent(
  organizationId: string,
  document: unknown,
  options: { dryRun?: boolean } = {},
  context?: ApiContext,
): Promise<AgentImportResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/import`, {
      organizationId,
      dry_run: options.dryRun ? 'true' : undefined,
    }),
    { method: 'POST' },
    { ctx: context, body: document, schema: agentImportResponseSchema },
  );
}

export async function improveAgentSystemPrompt(
  organizationId: string,
  payload: AgentSystemPromptImproveRequest,
  context?: ApiContext,
): Promise<AgentSystemPromptImproveResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/system-prompt/improve`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: agentSystemPromptImproveRequestSchema,
      schema: agentSystemPromptImproveResponseSchema,
    },
  );
}

export async function previewAgentSystemPrompt(
  organizationId: string,
  payload: AgentSystemPromptPreviewRequest,
  context?: ApiContext,
): Promise<AgentSystemPromptPreviewResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/system-prompt/preview`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      body: payload,
      requestSchema: agentSystemPromptPreviewRequestSchema,
      schema: agentSystemPromptPreviewResponseSchema,
    },
  );
}

type ImproveStreamEvent = { delta?: string; done?: boolean; error?: string };

/**
 * Streams a rewritten system prompt, yielding text deltas as they arrive.
 * Returns normally only once the server confirms the rewrite is complete;
 * a failed or truncated stream throws, so partial text is never mistaken for
 * the finished prompt.
 */
export async function* streamImprovedAgentSystemPrompt(
  organizationId: string,
  payload: AgentSystemPromptImproveRequest,
  options?: { signal?: AbortSignal },
): AsyncGenerator<string, void, unknown> {
  const response = await apiFetch(
    withQuery(`${baseUrl}/system-prompt/improve/stream`, { organizationId }),
    {
      method: 'POST',
      headers: { Accept: 'text/event-stream' },
      signal: options?.signal,
    },
    { body: payload, requestSchema: agentSystemPromptImproveRequestSchema },
  );

  if (!response.body) {
    throw new Error('Response body is empty');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const event = JSON.parse(
          line.slice('data: '.length),
        ) as ImproveStreamEvent;
        if (event.error) throw new Error(event.error);
        if (event.done) return;
        if (event.delta) yield event.delta;
      }
    }
  } finally {
    reader.releaseLock();
  }

  throw new Error('The improved system prompt stream ended unexpectedly');
}
