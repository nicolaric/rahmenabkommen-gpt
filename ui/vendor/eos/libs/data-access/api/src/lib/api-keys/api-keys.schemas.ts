import { z } from 'zod';

export const apiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  scopes: z.array(z.string()).nullable().optional(),
  created_at: z.string(),
  last_used_at: z.string().nullable().optional(),
  revoked_at: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
});

export type ApiKey = z.infer<typeof apiKeySchema>;

export const apiKeyListResponseSchema = z.object({
  data: z.array(apiKeySchema),
  count: z.number(),
  /** Longest lifetime of a new key in days; null when keys may never expire. */
  max_lifetime_days: z.number().int().nullable().optional(),
});

export type ApiKeyListResponse = z.infer<typeof apiKeyListResponseSchema>;

/** A key as an organization admin sees it, with its owner; never a secret. */
export const organizationApiKeySchema = apiKeySchema.extend({
  owner_identity_id: z.string(),
  owner_email: z.string().nullable().optional(),
  owner_name: z.string().nullable().optional(),
  owner_is_member: z.boolean(),
  public_ui: z.boolean().optional(),
  visitor_gateway: z.boolean().optional(),
});

export type OrganizationApiKey = z.infer<typeof organizationApiKeySchema>;

export const organizationApiKeyListResponseSchema = z.object({
  data: z.array(organizationApiKeySchema),
  count: z.number(),
});

export type OrganizationApiKeyListResponse = z.infer<
  typeof organizationApiKeyListResponseSchema
>;

// The API does not list its scopes; these mirror LEGACY_SCOPES, MANAGE_SCOPES
// and MCP_SCOPES in libs/python/api/identity/yeos_api_identity/api_keys/scopes.py.
const API_KEY_SCOPE_DOMAINS = [
  'members',
  'documents',
  'sources',
  'conversations',
  'api-keys',
  'organization',
  'billing',
  'usage',
  'integrations',
] as const;
const API_KEY_SCOPE_ACTIONS = ['read', 'write', 'admin', 'delete'] as const;

type LegacyApiKeyScope =
  `${(typeof API_KEY_SCOPE_DOMAINS)[number]}:${(typeof API_KEY_SCOPE_ACTIONS)[number]}`;

/**
 * One scope per administrative area, the same names as the permissions a
 * member needs there. Admin routes accept them next to the legacy scopes.
 */
export const API_KEY_MANAGE_SCOPES = [
  'documents:manage',
  'sources:manage',
  'brain:manage',
  'agents:manage',
  'automations:manage',
  'tools:manage',
  'workspaces:manage',
  'organization:manage',
  'members:manage',
  'billing:manage',
] as const;

/** The everyday scopes a new key is offered for using the organization. */
export const API_KEY_USE_SCOPES = [
  'conversations:read',
  'conversations:write',
  'conversations:delete',
  'documents:read',
  'organization:read',
  'organization:write',
  'members:read',
] as const satisfies readonly LegacyApiKeyScope[];

/**
 * yeos as an MCP server for Claude, ChatGPT, Cursor and other AI tools; they
 * reach only /mcp-server (openspec add-yeos-mcp-server D4).
 */
export const API_KEY_MCP_SCOPES = ['yeos:mcp.read', 'yeos:mcp.ask'] as const;

export type ApiKeyScope =
  | LegacyApiKeyScope
  | (typeof API_KEY_MANAGE_SCOPES)[number]
  | (typeof API_KEY_MCP_SCOPES)[number];

export const API_KEY_SCOPES: readonly ApiKeyScope[] = [
  ...API_KEY_SCOPE_DOMAINS.flatMap((domain) =>
    API_KEY_SCOPE_ACTIONS.map((action) => `${domain}:${action}` as const),
  ),
  ...API_KEY_MANAGE_SCOPES,
  ...API_KEY_MCP_SCOPES,
];

export const apiKeyCreateRequestSchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z
    .array(z.enum(API_KEY_SCOPES as [ApiKeyScope, ...ApiKeyScope[]]))
    .optional(),
  expires_at: z.string().datetime().optional(),
  expires_in_days: z.number().int().min(1).max(3650).optional(),
});

export type ApiKeyCreateRequest = z.infer<typeof apiKeyCreateRequestSchema>;

export const apiKeyCreateResponseSchema = z.object({
  api_key: z.string(),
  data: apiKeySchema,
});

export type ApiKeyCreateResponse = z.infer<typeof apiKeyCreateResponseSchema>;
