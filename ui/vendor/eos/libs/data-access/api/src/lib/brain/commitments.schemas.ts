import { z } from 'zod';

export const commitmentStatusSchema = z.enum([
  'suggested',
  'open',
  'in_progress',
  'blocked',
  'in_review',
  'done',
  'dismissed',
]);

/** Statuses a member can move a task to (`suggested` is never a target). */
export const commitmentTargetStatusSchema = z.enum([
  'open',
  'in_progress',
  'blocked',
  'in_review',
  'done',
  'dismissed',
]);

export const commitmentPrioritySchema = z.enum([
  'none',
  'low',
  'medium',
  'high',
  'urgent',
]);

export const commitmentSortSchema = z.enum(['due', 'priority', 'updated']);

export const triageFieldSchema = z.enum([
  'priority',
  'labels',
  'owner',
  'due_at',
  'duplicates',
]);

export const triageStateSchema = z.enum(['pending', 'accepted', 'dismissed']);

export const commitmentLabelRefSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  archived: z.boolean().optional().default(false),
});

/**
 * One AI triage suggestion. `value` is a priority string, a list of label
 * ids, an identity id, an ISO date or a list of duplicate tasks.
 */
export const commitmentTriageSuggestionSchema = z.object({
  value: z.unknown(),
  reason: z.string(),
  state: triageStateSchema.optional().default('pending'),
});

export const commitmentDuplicateSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  title: z.string(),
  reason: z.string().optional(),
  status: commitmentStatusSchema.optional(),
});

export const commitmentTriageSchema = z.object({
  status: z.enum(['not_started', 'running', 'done']),
  suggestions: z
    .record(z.string(), commitmentTriageSuggestionSchema)
    .optional()
    .default({}),
});

export const commitmentSchema = z.object({
  id: z.string().uuid(),
  number: z.number().int().positive(),
  organization_id: z.string().uuid(),
  workspace_id: z.string().uuid().nullable(),
  initiative_id: z.string().uuid().nullable(),
  initiative_title: z.string().nullable().optional(),
  labels: z.array(commitmentLabelRefSchema).optional().default([]),
  title: z.string(),
  details: z.string().nullable(),
  status: commitmentStatusSchema,
  priority: commitmentPrioritySchema.optional().default('none'),
  blocked_reason: z.string().nullable().optional(),
  origin: z.string(),
  due_at: z.string().nullable(),
  is_overdue: z.boolean(),
  owner_identity_id: z.string().nullable(),
  conversation_id: z.string().uuid().nullable(),
  message_id: z.string().uuid().nullable(),
  created_by: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  completed_at: z.string().nullable(),
  triage: commitmentTriageSchema.nullable().optional(),
});

export const commitmentListSchema = z.object({
  data: z.array(commitmentSchema),
  count: z.number().int().nonnegative(),
});

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

const MAX_LABELS_PER_COMMITMENT = 20;

export const commitmentCreateRequestSchema = z.object({
  title: z.string().trim().min(1).max(300),
  details: z.string().max(10_000).nullable().optional(),
  workspace_id: z.string().uuid().nullable().optional(),
  initiative_id: z.string().uuid().nullable().optional(),
  label_ids: z
    .array(z.string().uuid())
    .max(MAX_LABELS_PER_COMMITMENT)
    .optional(),
  owner_identity_id: z.string().max(36).nullable().optional(),
  due_at: isoDateSchema.nullable().optional(),
  priority: commitmentPrioritySchema.optional(),
});

export const commitmentUpdateRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    details: z.string().max(10_000).nullable(),
    initiative_id: z.string().uuid().nullable(),
    label_ids: z.array(z.string().uuid()).max(MAX_LABELS_PER_COMMITMENT),
    owner_identity_id: z.string().max(36).nullable(),
    due_at: isoDateSchema.nullable(),
    priority: commitmentPrioritySchema,
    /** Marks the change as an accepted AI proposal in the activity feed. */
    ai_assisted: z.boolean(),
  })
  .partial();

export const commitmentStatusRequestSchema = z.object({
  status: commitmentTargetStatusSchema,
  blocked_reason: z.string().max(500).nullable().optional(),
});

export const commitmentLabelSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  archived: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const commitmentLabelListSchema = z.object({
  data: z.array(commitmentLabelSchema),
});

export const commitmentLabelCreateRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export const commitmentLabelUpdateRequestSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  archived: z.boolean().optional(),
});

/**
 * A recorded change (`kind: 'event'`) or a comment (`kind: 'comment'`).
 * Owner values are identity ids, label values are `{id, name}` lists and
 * initiative values are `{id, title}`; the client renders the names.
 */
export const commitmentActivityEntrySchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(['event', 'comment']),
  event_type: z.string().nullable().optional(),
  old_value: z.unknown().optional(),
  new_value: z.unknown().optional(),
  body: z.string().nullable().optional(),
  actor_kind: z.enum(['member', 'agent', 'system']),
  actor_identity_id: z.string().nullable().optional(),
  on_behalf_of_identity_id: z.string().nullable().optional(),
  ai_assisted: z.boolean().optional().default(false),
  created_at: z.string(),
  edited_at: z.string().nullable().optional(),
  can_edit: z.boolean().optional().default(false),
});

export const commitmentActivityListSchema = z.object({
  data: z.array(commitmentActivityEntrySchema),
  next_cursor: z.string().nullable().optional(),
});

export const commitmentCommentRequestSchema = z.object({
  body: z.string().trim().min(1).max(10_000),
});

export const descriptionAnswerSchema = z.object({
  question: z.string().min(1).max(500),
  answer: z.string().trim().min(1).max(2_000),
});

export const descriptionAssistRequestSchema = z.object({
  answers: z.array(descriptionAnswerSchema).max(3).optional(),
});

export const descriptionAssistResponseSchema = z.object({
  kind: z.enum(['proposal', 'questions']),
  markdown: z.string().nullable().optional(),
  questions: z.array(z.string()).optional().default([]),
});

export type CommitmentStatus = z.infer<typeof commitmentStatusSchema>;
export type CommitmentTargetStatus = z.infer<
  typeof commitmentTargetStatusSchema
>;
export type CommitmentPriority = z.infer<typeof commitmentPrioritySchema>;
export type CommitmentSort = z.infer<typeof commitmentSortSchema>;
export type TriageField = z.infer<typeof triageFieldSchema>;
export type CommitmentLabelRef = z.infer<typeof commitmentLabelRefSchema>;
export type CommitmentTriageSuggestion = z.infer<
  typeof commitmentTriageSuggestionSchema
>;
export type CommitmentDuplicate = z.infer<typeof commitmentDuplicateSchema>;
export type CommitmentTriage = z.infer<typeof commitmentTriageSchema>;
export type Commitment = z.infer<typeof commitmentSchema>;
export type CommitmentList = z.infer<typeof commitmentListSchema>;
export type CommitmentCreateRequest = z.input<
  typeof commitmentCreateRequestSchema
>;
export type CommitmentUpdateRequest = z.input<
  typeof commitmentUpdateRequestSchema
>;
export type CommitmentStatusRequest = z.input<
  typeof commitmentStatusRequestSchema
>;
export type CommitmentLabel = z.infer<typeof commitmentLabelSchema>;
export type CommitmentLabelCreateRequest = z.infer<
  typeof commitmentLabelCreateRequestSchema
>;
export type CommitmentLabelUpdateRequest = z.infer<
  typeof commitmentLabelUpdateRequestSchema
>;
export type CommitmentActivityEntry = z.infer<
  typeof commitmentActivityEntrySchema
>;
export type CommitmentActivityList = z.infer<
  typeof commitmentActivityListSchema
>;
export type CommitmentCommentRequest = z.infer<
  typeof commitmentCommentRequestSchema
>;
export type DescriptionAnswer = z.infer<typeof descriptionAnswerSchema>;
export type DescriptionAssistRequest = z.infer<
  typeof descriptionAssistRequestSchema
>;
export type DescriptionAssistResponse = z.infer<
  typeof descriptionAssistResponseSchema
>;
