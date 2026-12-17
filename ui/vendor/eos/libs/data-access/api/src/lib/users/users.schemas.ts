import { z } from 'zod';

export const updateProfileRequestSchema = z.object({
  first_name: z.string().min(1).max(100).optional(),
  last_name: z.string().min(1).max(100).optional(),
  webauthn_login_enabled: z.boolean().optional(),
  locale: z.enum(['en', 'de', 'fr']).optional(),
  theme: z.enum(['light', 'dark']).optional(),
});

export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

export const profileResponseSchema = z.object({
  identity_id: z.string(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  email: z.string().nullable(),
  webauthn_login_enabled: z.boolean(),
  locale: z.string().nullable().optional(),
  theme: z.enum(['light', 'dark']).nullable().optional(),
});

export type ProfileResponse = z.infer<typeof profileResponseSchema>;

export const mfaStatusResponseSchema = z.object({
  totp_enabled: z.boolean(),
  passkey_enabled: z.boolean().default(false),
  passkey_login_enabled: z.boolean().default(false),
  show_setup_prompt: z.boolean(),
});

export type MfaStatusResponse = z.infer<typeof mfaStatusResponseSchema>;

export const adminUserOrganizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  // 'business', or a chat.yeos.ai consumer kind.
  kind: z.string(),
  role: z.string(),
});

export type AdminUserOrganization = z.infer<typeof adminUserOrganizationSchema>;

export const adminUserSchema = z.object({
  identity_id: z.string(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  email: z.string().nullable(),
  state: z.string().nullable(),
  schema_id: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  organization_count: z.number(),
  // Optional so the admin page keeps working against an older API.
  organizations: z.array(adminUserOrganizationSchema).default([]),
  last_login_at: z.string().nullable(),
  last_activity_at: z.string().nullable(),
  conversation_count: z.number(),
  question_count: z.number(),
  api_question_count: z.number(),
  document_count: z.number(),
  agent_count: z.number(),
  automation_count: z.number(),
  deliverable_count: z.number(),
  integration_count: z.number(),
  // utm_source of a chat.yeos.ai signup; null for direct signups. Optional so
  // the admin page keeps working against an API that does not send it yet.
  signup_source: z.string().nullable().optional(),
});

export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserSortFields = [
  'email',
  'state',
  'organization_count',
  'created_at',
  'last_login_at',
  'last_activity_at',
  'conversation_count',
  'question_count',
  'api_question_count',
  'document_count',
  'agent_count',
  'automation_count',
  'deliverable_count',
  'integration_count',
  'signup_source',
] as const;

export type AdminUserSortField = (typeof adminUserSortFields)[number];

export const adminUserSegments = [
  'never_logged_in',
  'never_asked',
  'no_documents',
  'active',
  'dormant',
] as const;

export type AdminUserSegment = (typeof adminUserSegments)[number];

export const adminUserListResponseSchema = z.object({
  data: z.array(adminUserSchema),
  page: z.number(),
  page_size: z.number(),
  count: z.number(),
  total: z.number(),
  has_more: z.boolean(),
  // Optional so the admin page keeps working against an older API.
  signup_sources: z.array(z.string()).default([]),
  segment_counts: z
    .partialRecord(z.enum(adminUserSegments), z.number())
    .default({}),
  segment_total: z.number().optional(),
  // The organization the list is filtered to, when it has members.
  organization: z
    .object({ id: z.string(), name: z.string() })
    .nullable()
    .optional(),
});

export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

/** An AI tool (MCP client) the member connected to yeos. */
export const connectedAppSchema = z.object({
  client_id: z.string(),
  name: z.string(),
  verified_host: z.string().nullable(),
  scopes: z.array(z.string()),
  organizations: z.array(
    z.object({ id: z.string(), name: z.string().nullable() }),
  ),
  connected_at: z.string().nullable(),
});

export const connectedAppListSchema = z.object({
  apps: z.array(connectedAppSchema),
});

export type ConnectedApp = z.infer<typeof connectedAppSchema>;
