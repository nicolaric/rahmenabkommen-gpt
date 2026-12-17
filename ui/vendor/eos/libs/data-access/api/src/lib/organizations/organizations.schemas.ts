import { z } from 'zod';

export const answerRetrievalDepthSchema = z.enum([
  'fast',
  'balanced',
  'thorough',
  'exhaustive',
]);

export type AnswerRetrievalDepth = z.infer<typeof answerRetrievalDepthSchema>;

/** Which actions yeos asks a person to approve during a chat. */
export const chatApprovalPolicySchema = z.enum([
  'none',
  'external_actions',
  'all_actions',
]);

export type ChatApprovalPolicy = z.infer<typeof chatApprovalPolicySchema>;

export const DEFAULT_CHAT_APPROVAL_POLICY: ChatApprovalPolicy =
  'external_actions';

export const chatApprovalPolicyResponseSchema = z.object({
  chat_approval_policy: chatApprovalPolicySchema,
});

/** Whether the organization allows public deltos links and external email
 * invitations (admins change them with `updateOrganization`). */
export const deltosSharingSettingsSchema = z.object({
  deltos_public_links: z.boolean(),
  deltos_external_email: z.boolean(),
});

export type DeltosSharingSettings = z.infer<typeof deltosSharingSettingsSchema>;

export type ChatApprovalPolicyResponse = z.infer<
  typeof chatApprovalPolicyResponseSchema
>;

/** Where the creator came from: the first campaign visit on yeos.ai. */
export const signupAttributionSchema = z.object({
  source: z.string().optional(),
  medium: z.string().optional(),
  campaign: z.string().optional(),
  click_id: z.string().optional(),
  landing_page: z.string().optional(),
});

export type SignupAttribution = z.infer<typeof signupAttributionSchema>;

export const organizationCreateRequestSchema = z.object({
  name: z.string(),
  description: z.string().nullable().optional(),
  locale: z.enum(['en', 'de', 'fr']).optional(),
  signup: signupAttributionSchema.optional(),
});

export type OrganizationCreateRequest = z.infer<
  typeof organizationCreateRequestSchema
>;

/**
 * All fields optional, mirroring the API: PUT /organizations/{id} accepts a
 * partial update and rejects only a payload with nothing set. Requiring `name`
 * here would make single-field updates (e.g. a settings toggle) fail client-side
 * validation before the request was ever sent.
 */
export const organizationUpdateRequestSchema = z.object({
  name: z.string().optional(),
  description: z.string().nullable().optional(),
  system_prompt: z.string().nullable().optional(),
  llm_model: z.string().max(100).nullable().optional(),
  enable_workspaces: z.boolean().optional(),
  answer_retrieval_depth: answerRetrievalDepthSchema.optional(),
  conversation_learning_capture_enabled: z.boolean().optional(),
  brain_enabled: z.boolean().optional(),
  api_paid_overage_enabled: z.boolean().optional(),
  api_overage_cap_minor_units: z.number().int().min(0).optional(),
  chat_approval_policy: chatApprovalPolicySchema.optional(),
  /** deltos sharing: public links and external email invitations. */
  deltos_public_links: z.boolean().optional(),
  deltos_external_email: z.boolean().optional(),
});

export type OrganizationUpdateRequest = z.infer<
  typeof organizationUpdateRequestSchema
>;

/**
 * Boolean plan entitlements, keyed by feature name. Kept open-ended so a newer
 * API that reports additional features does not fail validation in an older
 * client; unknown features are simply ignored by callers.
 */
export const organizationFeaturesSchema = z.record(z.string(), z.boolean());

export type OrganizationFeatures = z.infer<typeof organizationFeaturesSchema>;

export const organizationResponseSchema = z.object({
  id: z.string(),
  llm_model: z.string().max(100).nullable().optional(),
  conversation_learning_capture_enabled: z.boolean().default(false),
  brain_enabled: z.boolean().default(false),
  chat_approval_policy: chatApprovalPolicySchema.optional(),
  deltos_public_links: z.boolean().nullish(),
  deltos_external_email: z.boolean().nullish(),
});

/** An organization the caller belongs to, as listed by GET /organizations. */
export const organizationListItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  system_prompt: z.string().nullable().optional(),
  llm_model: z.string().nullable().optional(),
  enable_workspaces: z.boolean().optional(),
  conversation_learning_capture_enabled: z.boolean().optional(),
  brain_enabled: z.boolean().optional(),
  answer_retrieval_depth: answerRetrievalDepthSchema.optional(),
  created_at: z.string(),
  subscription_status: z.string().nullable().optional(),
  logo_content_hash: z.string().nullable().optional(),
  features: organizationFeaturesSchema.optional(),
  user_role: z.string().nullable().optional(),
  /** The caller's permissions here, e.g. `documents:manage`. */
  permissions: z.array(z.string()).optional(),
  /** Whether members may share deltos publicly and with external emails. */
  deltos_public_links: z.boolean().optional(),
  deltos_external_email: z.boolean().optional(),
});

export type OrganizationListItem = z.infer<typeof organizationListItemSchema>;

export const organizationListResponseSchema = z.object({
  data: z.array(organizationListItemSchema),
  count: z.number(),
});

export type OrganizationListResponse = z.infer<
  typeof organizationListResponseSchema
>;

export const organizationLocaleResponseSchema = z.object({
  locale: z.enum(['en', 'de', 'fr']),
});

export type OrganizationLocaleResponse = z.infer<
  typeof organizationLocaleResponseSchema
>;

export const organizationLogoResponseSchema = z.object({
  logo_content_hash: z.string(),
});

/**
 * Included and paid-overage usage for an organization.
 *
 * Amounts are integer minor currency units (rappen/cents), never floats: they
 * are summed server-side across many message rows, and the UI is the only place
 * that should convert to a human-readable amount.
 */
export const overageUsageResponseSchema = z.object({
  included_used: z.number().int(),
  included_limit: z.number().int().nullable(),
  documents_used: z.number().int(),
  documents_limit: z.number().int().nullable(),
  agents_used: z.number().int(),
  agents_limit: z.number().int().nullable(),
  tools_used: z.number().int(),
  tools_limit: z.number().int().nullable(),
  api_paid_overage_enabled: z.boolean(),
  overage_accrued_minor_units: z.number().int(),
  overage_cap_minor_units: z.number().int(),
  currency: z.string(),
  period_start: z.string(),
  ineligibility_reason: z.string().nullable(),
  overage_available: z.boolean(),
});

export type OverageUsageResponse = z.infer<typeof overageUsageResponseSchema>;

export type OrganizationLogoResponse = z.infer<
  typeof organizationLogoResponseSchema
>;

export type OrganizationResponse = z.infer<
  typeof organizationResponseSchema
> & {
  [key: string]: unknown;
};

export const adminOrganizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  kind: z.string(),
  creator_identity_id: z.string(),
  owner_identity_id: z.string(),
  owner_email: z.string().nullable(),
  owner_name: z.string().nullable(),
  is_deactivated: z.boolean(),
  subscription_status: z.string(),
  stripe_customer_id: z.string().nullable(),
  beta_features: z.array(z.string()).default([]),
  signup_source: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  member_count: z.number(),
  document_count: z.number(),
  question_count: z.number(),
  recent_question_count: z.number(),
  active_member_count: z.number(),
  last_activity_at: z.string().nullable(),
});

export type AdminOrganization = z.infer<typeof adminOrganizationSchema>;

export const adminOrganizationSortFields = [
  'name',
  'created_at',
  'member_count',
  'document_count',
  'question_count',
  'recent_question_count',
  'active_member_count',
  'last_activity_at',
  'subscription_status',
  'owner_email',
] as const;

export type AdminOrganizationSortField =
  (typeof adminOrganizationSortFields)[number];

export const adminOrganizationSegments = [
  'never_asked',
  'no_documents',
  'solo',
  'active',
  'dormant',
] as const;

export type AdminOrganizationSegment =
  (typeof adminOrganizationSegments)[number];

export const adminOrganizationListResponseSchema = z.object({
  data: z.array(adminOrganizationSchema),
  page: z.number(),
  page_size: z.number(),
  count: z.number(),
  total: z.number(),
  has_more: z.boolean(),
  subscription_statuses: z.array(z.string()).default([]),
  segment_counts: z
    .partialRecord(z.enum(adminOrganizationSegments), z.number())
    .default({}),
  segment_total: z.number(),
});

export type AdminOrganizationListResponse = z.infer<
  typeof adminOrganizationListResponseSchema
>;

export const betaFeatureSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
});
export type BetaFeature = z.infer<typeof betaFeatureSchema>;

export const betaFeatureListResponseSchema = z.object({
  data: z.array(betaFeatureSchema),
});
export type BetaFeatureListResponse = z.infer<
  typeof betaFeatureListResponseSchema
>;

export const organizationBetaFeaturesRequestSchema = z.object({
  beta_features: z.array(z.string()).max(50),
});
export type OrganizationBetaFeaturesRequest = z.infer<
  typeof organizationBetaFeaturesRequestSchema
>;

export const organizationBetaFeaturesResponseSchema = z.object({
  organization_id: z.string(),
  beta_features: z.array(z.string()),
});
export type OrganizationBetaFeaturesResponse = z.infer<
  typeof organizationBetaFeaturesResponseSchema
>;

const auditEventPersonSchema = z.object({
  identity_id: z.string(),
  name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
});

export type AuditEventPerson = z.infer<typeof auditEventPersonSchema>;

/** One change to who may do what in an organization. */
export const auditEventSchema = z.object({
  id: z.string(),
  /** Dotted verb, e.g. `member.role_changed`. */
  action: z.string(),
  created_at: z.string(),
  actor: auditEventPersonSchema.nullable().optional(),
  target_type: z.string(),
  target_id: z.string(),
  target: auditEventPersonSchema.nullable().optional(),
  workspace_id: z.string().nullable().optional(),
  workspace_name: z.string().nullable().optional(),
  /** `chat` when yeos proposed the change in a conversation and the member
   * confirmed it. */
  source: z.string().nullable().optional(),
  before: z.record(z.string(), z.unknown()).nullable().optional(),
  after: z.record(z.string(), z.unknown()).nullable().optional(),
});

export type AuditEvent = z.infer<typeof auditEventSchema>;

export const auditEventsPageSchema = z.object({
  data: z.array(auditEventSchema),
  /** Pass as `before` to load older events; null at the end. */
  next_before: z.string().nullable().optional(),
  /** Everyone who made a change in this log, for filtering by person. */
  actors: z.array(auditEventPersonSchema).optional().default([]),
});

/** Narrows the audit log; every part is optional. */
export type AuditEventFilters = {
  /** An identity id, or `system` for changes yeos made itself. */
  actor?: string | null;
  area?: string | null;
  kind?: string | null;
  /** ISO timestamps: at or after `since`, before `until`. */
  since?: string | null;
  until?: string | null;
};

export type AuditEventsPage = z.infer<typeof auditEventsPageSchema>;
