import {
  apiFetch,
  apiFetchJson,
  withQuery,
  type ApiContext,
} from '@yeos/data-access/shared';
import type {
  McpDiscoverRequest,
  McpDiscoverResponse,
  McpMemberConnectionStartRequest,
  McpMemberServerListResponse,
  McpOAuth2CallbackUrlResponse,
  McpOAuth2DiscoveryResponse,
  McpOAuth2StartRequest,
  McpOAuth2StartResponse,
  McpServer,
  McpServerCreateRequest,
  McpServerDeleteResponse,
  McpServerListResponse,
  McpServerUpdateRequest,
  McpTestConnectionResponse,
  McpServerToolsApprovalRequest,
  McpTool,
  McpToolListResponse,
  McpToolUpdateRequest,
} from './mcp.schemas';
import {
  mcpDiscoverRequestSchema,
  mcpDiscoverResponseSchema,
  mcpMemberConnectionStartRequestSchema,
  mcpMemberServerListResponseSchema,
  mcpOAuth2CallbackUrlResponseSchema,
  mcpOAuth2DiscoveryResponseSchema,
  mcpOAuth2StartRequestSchema,
  mcpOAuth2StartResponseSchema,
  mcpServerCreateRequestSchema,
  mcpServerDeleteResponseSchema,
  mcpServerListResponseSchema,
  mcpServerSchema,
  mcpServerUpdateRequestSchema,
  mcpServerToolsApprovalRequestSchema,
  mcpTestConnectionResponseSchema,
  mcpToolListResponseSchema,
  mcpToolSchema,
  mcpToolUpdateRequestSchema,
} from './mcp.schemas';

const baseUrl = `${import.meta.env.VITE_API_URL}/mcp`;

export async function listMcpServers(
  organizationId: string,
  context?: ApiContext,
): Promise<McpServerListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: mcpServerListResponseSchema },
  );
}

export async function getMcpServer(
  organizationId: string,
  serverId: string,
  context?: ApiContext,
): Promise<McpServer> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: mcpServerSchema },
  );
}

/**
 * Per-user connections as a member without admin rights sees them: name and
 * their own sign-in status, no configuration. Admins use `listMcpServers`.
 */
export async function listMemberMcpConnections(
  organizationId: string,
  context?: ApiContext,
): Promise<McpMemberServerListResponse> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: mcpMemberServerListResponseSchema },
  );
}

/** Start the current member's own sign-in to a per-user connection. */
export async function startMcpMemberConnection(
  organizationId: string,
  serverId: string,
  payload: McpMemberConnectionStartRequest = {},
  context?: ApiContext,
): Promise<McpOAuth2StartResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/connection/start`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: mcpMemberConnectionStartRequestSchema,
      schema: mcpOAuth2StartResponseSchema,
      body: payload,
    },
  );
}

export async function disconnectMcpMemberConnection(
  organizationId: string,
  serverId: string,
  context?: ApiContext,
): Promise<void> {
  await apiFetch(
    withQuery(`${baseUrl}/${serverId}/connection`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context },
  );
}

/**
 * Switch a shared sign-in connection to per-user sign-in. The client
 * configuration and tools are kept; the shared account's tokens are removed.
 */
export async function switchMcpServerToPerUser(
  organizationId: string,
  serverId: string,
  context?: ApiContext,
): Promise<McpServer> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/switch-to-per-user`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: mcpServerSchema },
  );
}

export async function createMcpServer(
  organizationId: string,
  payload: McpServerCreateRequest,
  context?: ApiContext,
): Promise<McpServer> {
  return apiFetchJson(
    withQuery(baseUrl, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: mcpServerCreateRequestSchema,
      schema: mcpServerSchema,
      body: payload,
    },
  );
}

export async function updateMcpServer(
  organizationId: string,
  serverId: string,
  payload: McpServerUpdateRequest,
  context?: ApiContext,
): Promise<McpServer> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: mcpServerUpdateRequestSchema,
      schema: mcpServerSchema,
      body: payload,
    },
  );
}

export async function deleteMcpServer(
  organizationId: string,
  serverId: string,
  context?: ApiContext,
): Promise<McpServerDeleteResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}`, { organizationId }),
    { method: 'DELETE' },
    { ctx: context, schema: mcpServerDeleteResponseSchema },
  );
}

export async function testMcpServerPayload(
  organizationId: string,
  payload: McpServerCreateRequest,
  context?: ApiContext,
): Promise<McpTestConnectionResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/test`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: mcpServerCreateRequestSchema,
      schema: mcpTestConnectionResponseSchema,
      body: payload,
    },
  );
}

export async function discoverMcpOAuth2(
  organizationId: string,
  serverId: string,
  context?: ApiContext,
): Promise<McpOAuth2DiscoveryResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/oauth2/discover`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: mcpOAuth2DiscoveryResponseSchema },
  );
}

export async function startMcpOAuth2(
  organizationId: string,
  serverId: string,
  payload: McpOAuth2StartRequest = {},
  context?: ApiContext,
): Promise<McpOAuth2StartResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/oauth2/start`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: mcpOAuth2StartRequestSchema,
      schema: mcpOAuth2StartResponseSchema,
      body: payload,
    },
  );
}

/** The redirect URI to register at the identity provider (e.g. SAP IAS). */
export async function getMcpOAuth2CallbackUrl(
  organizationId: string,
  context?: ApiContext,
): Promise<McpOAuth2CallbackUrlResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/oauth2/callback-url`, { organizationId }),
    { method: 'GET' },
    { ctx: context, schema: mcpOAuth2CallbackUrlResponseSchema },
  );
}

export async function testMcpServer(
  organizationId: string,
  serverId: string,
  context?: ApiContext,
): Promise<McpTestConnectionResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/test`, { organizationId }),
    { method: 'POST' },
    { ctx: context, schema: mcpTestConnectionResponseSchema },
  );
}

export async function discoverMcpTools(
  organizationId: string,
  serverId: string,
  payload: McpDiscoverRequest = {},
  context?: ApiContext,
): Promise<McpDiscoverResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/discover`, { organizationId }),
    { method: 'POST' },
    {
      ctx: context,
      requestSchema: mcpDiscoverRequestSchema,
      schema: mcpDiscoverResponseSchema,
      body: payload,
    },
  );
}

export async function updateMcpTool(
  organizationId: string,
  toolId: string,
  payload: McpToolUpdateRequest,
  context?: ApiContext,
): Promise<McpTool> {
  return apiFetchJson(
    withQuery(`${baseUrl}/tools/${toolId}`, { organizationId }),
    { method: 'PATCH' },
    {
      ctx: context,
      requestSchema: mcpToolUpdateRequestSchema,
      schema: mcpToolSchema,
      body: payload,
    },
  );
}

/** Sets one approval level on every tool of a server. */
export async function setMcpServerToolsApproval(
  organizationId: string,
  serverId: string,
  payload: McpServerToolsApprovalRequest,
  context?: ApiContext,
): Promise<McpToolListResponse> {
  return apiFetchJson(
    withQuery(`${baseUrl}/${serverId}/tools/approval`, { organizationId }),
    { method: 'PUT' },
    {
      ctx: context,
      requestSchema: mcpServerToolsApprovalRequestSchema,
      schema: mcpToolListResponseSchema,
      body: payload,
    },
  );
}
