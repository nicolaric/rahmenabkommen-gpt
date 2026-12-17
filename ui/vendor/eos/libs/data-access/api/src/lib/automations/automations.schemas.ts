import { z } from 'zod';

export const automationStatusSchema = z.enum(['active', 'paused', 'archived']);
export const automationApprovalPolicySchema = z.enum([
  'none',
  'external_actions',
  'all_actions',
]);
export type AutomationApprovalPolicy = z.infer<
  typeof automationApprovalPolicySchema
>;
export const automationTriggerTypeSchema = z.enum([
  'manual',
  'schedule',
  'webhook',
  'event',
  // A run another run of the same task assigned work to; never a trigger.
  'assigned',
  // A member submitted a form an admin defined on the automation.
  'form',
]);
export const automationTriggerStatusSchema = z.enum([
  'active',
  'paused',
  'archived',
]);
export const automationRunStatusSchema = z.enum([
  'queued',
  'running',
  'waiting',
  'approval_required',
  'completed',
  'failed',
  'skipped',
  'cancelled',
]);
export type AutomationRunStatus = z.infer<typeof automationRunStatusSchema>;
export const automationRunEventTypeSchema = z.enum([
  'trigger_received',
  'run_queued',
  'run_started',
  'model_turn',
  'tool_call_started',
  'tool_call_finished',
  'approval_requested',
  'approval_decided',
  'wait_started',
  'continuation_queued',
  'run_completed',
  'run_failed',
  'run_cancelled',
  'task_assigned',
  'rerun_requested',
  'error',
]);

const jsonObjectSchema = z.record(z.string(), z.unknown());

export const automationSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  workspace_id: z.string().nullable(),
  // null: a task that runs as yeos itself, not as an agent.
  agent_id: z.string().nullable(),
  owner_identity_id: z.string().nullable(),
  name: z.string(),
  instruction: z.string(),
  status: automationStatusSchema,
  approval_policy: automationApprovalPolicySchema,
  findings_only: z.boolean().default(false),
  notification_settings: jsonObjectSchema,
  // Why the system paused it, e.g. `owner_not_authorized`.
  paused_reason: z.string().nullable().optional(),
  // Whether the caller owns it; changes by anyone else make them its owner.
  owned_by_caller: z.boolean().nullable().optional(),
  next_run_at: z.string().nullable(),
  last_run_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Automation = z.infer<typeof automationSchema>;

export const automationListResponseSchema = z.object({
  data: z.array(automationSchema),
  count: z.number(),
});
export type AutomationListResponse = z.infer<
  typeof automationListResponseSchema
>;

export const automationTriggerSchema = z.object({
  id: z.string(),
  automation_id: z.string(),
  trigger_type: automationTriggerTypeSchema,
  config: jsonObjectSchema,
  status: automationTriggerStatusSchema,
  next_run_at: z.string().nullable(),
  last_triggered_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type AutomationTrigger = z.infer<typeof automationTriggerSchema>;

export const automationTriggerListResponseSchema = z.object({
  data: z.array(automationTriggerSchema),
  count: z.number(),
});
export type AutomationTriggerListResponse = z.infer<
  typeof automationTriggerListResponseSchema
>;

export const automationTriggerCreatedResponseSchema = z.object({
  trigger: automationTriggerSchema,
  webhook_token: z.string().nullable(),
  webhook_secret: z.string().nullable(),
});
export type AutomationTriggerCreatedResponse = z.infer<
  typeof automationTriggerCreatedResponseSchema
>;

export const webhookTriggerTokenResponseSchema = z.object({
  webhook_token: z.string(),
});
export type WebhookTriggerTokenResponse = z.infer<
  typeof webhookTriggerTokenResponseSchema
>;

export const automationRunSchema = z.object({
  id: z.string(),
  workspace_id: z.string().nullable(),
  automation_id: z.string().nullable(),
  trigger_id: z.string().nullable(),
  agent_id: z.string().nullable(),
  conversation_id: z.string().nullable(),
  trigger_type: automationTriggerTypeSchema,
  // The run that assigned this one work; set for `assigned` runs only.
  parent_run_id: z.string().nullable().optional(),
  // The run this one repeats ("Run again").
  rerun_of_run_id: z.string().nullable().optional(),
  // What a member submitted; set for `form` runs only.
  form_submission: z
    .object({
      title: z.string().nullable(),
      submitted_by: z.string().nullable(),
      submitted_by_name: z.string().nullable().optional(),
      values: z.array(
        z.object({
          key: z.string(),
          label: z.string(),
          type: z.string(),
          value: z.unknown(),
        }),
      ),
    })
    .nullable()
    .optional(),
  status: automationRunStatusSchema,
  scheduled_for: z.string().nullable(),
  version: z.number(),
  failure_message: z.string().nullable(),
  started_at: z.string().nullable(),
  waiting_until: z.string().nullable(),
  finished_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type AutomationRun = z.infer<typeof automationRunSchema>;

export const automationRunPageResponseSchema = z.object({
  data: z.array(automationRunSchema),
  next_cursor: z.string().nullable(),
});
export type AutomationRunPageResponse = z.infer<
  typeof automationRunPageResponseSchema
>;

export const automationRunEventSchema = z.object({
  id: z.number(),
  run_id: z.string(),
  event_type: automationRunEventTypeSchema,
  summary: z.string(),
  payload: jsonObjectSchema,
  created_at: z.string(),
});
export type AutomationRunEvent = z.infer<typeof automationRunEventSchema>;

export const automationRunEventPageResponseSchema = z.object({
  data: z.array(automationRunEventSchema),
  next_after_id: z.number().nullable(),
});
export type AutomationRunEventPageResponse = z.infer<
  typeof automationRunEventPageResponseSchema
>;

export const automationCreateRequestSchema = z.object({
  agent_id: z.string(),
  name: z.string().min(1).max(100),
  instruction: z.string().min(1).max(4000),
  workspace_id: z.string().nullable().optional(),
  approval_policy: automationApprovalPolicySchema.optional(),
  findings_only: z.boolean().optional(),
  notification_settings: jsonObjectSchema.optional(),
});
export type AutomationCreateRequest = z.infer<
  typeof automationCreateRequestSchema
>;

export const automationUpdateRequestSchema = z.object({
  agent_id: z.string().optional(),
  name: z.string().min(1).max(100).optional(),
  instruction: z.string().min(1).max(4000).optional(),
  workspace_id: z.string().nullable().optional(),
  approval_policy: automationApprovalPolicySchema.optional(),
  findings_only: z.boolean().optional(),
  notification_settings: jsonObjectSchema.optional(),
});
export type AutomationUpdateRequest = z.infer<
  typeof automationUpdateRequestSchema
>;

export const automationStatusRequestSchema = z.object({
  status: automationStatusSchema,
});
export type AutomationStatusRequest = z.infer<
  typeof automationStatusRequestSchema
>;

export const automationTriggerCreateRequestSchema = z.object({
  trigger_type: automationTriggerTypeSchema,
  config: jsonObjectSchema.optional(),
});
export type AutomationTriggerCreateRequest = z.infer<
  typeof automationTriggerCreateRequestSchema
>;

export const automationTriggerUpdateRequestSchema = z.object({
  config: jsonObjectSchema.optional(),
  status: automationTriggerStatusSchema.optional(),
});
export type AutomationTriggerUpdateRequest = z.infer<
  typeof automationTriggerUpdateRequestSchema
>;

export const manualAutomationInvocationRequestSchema = z.object({
  context: jsonObjectSchema.optional(),
});
export type ManualAutomationInvocationRequest = z.infer<
  typeof manualAutomationInvocationRequestSchema
>;

export const automationRunApprovalStatusSchema = z.enum([
  'pending',
  'approved',
  'rejected',
  'expired',
]);

export const automationRunApprovalKindSchema = z.enum([
  'automation',
  'chat_action',
]);
export type AutomationRunApprovalKind = z.infer<
  typeof automationRunApprovalKindSchema
>;

/** An action a paused automation run waits on before it continues. */
export const automationRunApprovalSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  tool_name: z.string(),
  summary: z.string(),
  status: automationRunApprovalStatusSchema,
  decision_note: z.string().nullable(),
  decided_by: z.string().nullable(),
  decided_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  executed_at: z.string().nullable(),
  created_at: z.string(),
  can_decide: z.boolean(),
  // Optional context; older API responses omit it.
  // Missing means 'automation'.
  kind: automationRunApprovalKindSchema.optional(),
  /**
   * The proposed tool arguments, sanitized by the API: secret-looking values
   * are "[redacted]" and long values are truncated with "…". Null when the
   * viewer may not see the conversation.
   */
  arguments_preview: jsonObjectSchema.nullable().optional(),
  automation_name: z.string().nullable().optional(),
  agent_name: z.string().nullable().optional(),
  conversation_id: z.string().nullable().optional(),
  workspace_id: z.string().nullable().optional(),
});
export type AutomationRunApproval = z.infer<typeof automationRunApprovalSchema>;

export const automationRunApprovalListResponseSchema = z.object({
  data: z.array(automationRunApprovalSchema),
});
export type AutomationRunApprovalListResponse = z.infer<
  typeof automationRunApprovalListResponseSchema
>;

/** Pending approvals across the organization that the caller may see. */
export const automationApprovalInboxResponseSchema = z.object({
  data: z.array(automationRunApprovalSchema),
  has_more: z.boolean().default(false),
});
export type AutomationApprovalInboxResponse = z.infer<
  typeof automationApprovalInboxResponseSchema
>;

export const automationRunApprovalDecisionRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(2000).nullable().optional(),
});
export type AutomationRunApprovalDecisionRequest = z.infer<
  typeof automationRunApprovalDecisionRequestSchema
>;

export const formFieldTypeSchema = z.enum([
  'text',
  'textarea',
  'number',
  'date',
  'select',
  'checkbox',
]);
export type FormFieldType = z.infer<typeof formFieldTypeSchema>;

export const formFieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: formFieldTypeSchema,
  required: z.boolean(),
  options: z.array(z.string()).nullable().optional(),
  help_text: z.string().nullable().optional(),
  max_length: z.number().nullable().optional(),
});
export type FormField = z.infer<typeof formFieldSchema>;

/** A form trigger's definition, stored as its config. */
export const formDefinitionSchema = z.object({
  title: z.string(),
  description: z.string().nullable().optional(),
  fields: z.array(formFieldSchema),
});
export type FormDefinition = z.infer<typeof formDefinitionSchema>;

/** An active form a member may submit. */
export const memberFormSchema = formDefinitionSchema.extend({
  trigger_id: z.string(),
  automation_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  workspace_id: z.string().nullable(),
});
export type MemberForm = z.infer<typeof memberFormSchema>;

export const memberFormListResponseSchema = z.object({
  data: z.array(memberFormSchema),
});
export type MemberFormListResponse = z.infer<
  typeof memberFormListResponseSchema
>;

export const formSubmissionRequestSchema = z.object({
  values: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null()]),
  ),
});
export type FormSubmissionRequest = z.infer<typeof formSubmissionRequestSchema>;
