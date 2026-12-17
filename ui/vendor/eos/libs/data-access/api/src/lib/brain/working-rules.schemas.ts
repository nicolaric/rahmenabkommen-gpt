import { z } from 'zod';

/** Limits the API enforces (openspec add-brain-working-rules, D9). */
export const WORKING_RULE_SUMMARY_MAX = 200;
export const WORKING_RULE_BODY_MAX = 20_000;
export const WORKING_RULE_REFERENCE_FILES_MAX = 3;
export const WORKING_RULE_TEMPLATE_BODY_MAX = 30_000;

export const workingRuleScopeSchema = z.enum([
  'organization',
  'workspace',
  'template',
]);

export const workingRuleStatusSchema = z.enum(['active', 'archived']);

export const workingRuleSourceTypeSchema = z.enum(['brain', 'chat', 'restore']);

export const workingRuleReferenceFileSchema = z.object({
  id: z.string(),
  /** Null when the document was removed after it was linked. */
  name: z.string().nullable().optional(),
});

export const workingRuleVersionSchema = z.object({
  version_no: z.number().int(),
  summary: z.string(),
  rule_text: z.string(),
  why: z.string().nullable().optional(),
  how_to_apply: z.string().nullable().optional(),
  examples: z.string().nullable().optional(),
  reference_files: z.array(workingRuleReferenceFileSchema).default([]),
  reason: z.string().nullable().optional(),
  source_type: workingRuleSourceTypeSchema,
  source_conversation_id: z.string().nullable().optional(),
  source_message_id: z.string().nullable().optional(),
  restored_from_version_no: z.number().int().nullable().optional(),
  author_id: z.string().nullable().optional(),
  confirmed_by: z.string().nullable().optional(),
  /** Display names, filled in the version history. */
  author_name: z.string().nullable().optional(),
  confirmed_by_name: z.string().nullable().optional(),
  created_at: z.string(),
});

export const workingRuleSchema = z.object({
  id: z.string(),
  scope: workingRuleScopeSchema,
  workspace_id: z.string().nullable().optional(),
  template_key: z.string().nullable().optional(),
  /** The bound template's current name. */
  template_name: z.string().nullable().optional(),
  status: workingRuleStatusSchema,
  current: workingRuleVersionSchema,
  created_by: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  archived_at: z.string().nullable().optional(),
  archived_by: z.string().nullable().optional(),
  last_read_at: z.string().nullable().optional(),
  can_edit: z.boolean().default(false),
});

export const workingRuleListSchema = z.object({
  items: z.array(workingRuleSchema),
  limit_per_scope: z.number().int(),
});

export const workingRuleVersionListSchema = z.object({
  items: z.array(workingRuleVersionSchema),
});

const workingRuleContentRequestSchema = z.object({
  summary: z.string().min(1),
  rule_text: z.string().min(1),
  why: z.string().nullable().optional(),
  how_to_apply: z.string().nullable().optional(),
  examples: z.string().nullable().optional(),
  reference_file_ids: z.array(z.string()).default([]),
});

export const workingRuleCreateRequestSchema =
  workingRuleContentRequestSchema.extend({
    scope: z.enum(['organization', 'workspace', 'template']),
    workspace_id: z.string().nullable().optional(),
    /** Required for a template rule; it then lives where the template lives. */
    template_id: z.string().nullable().optional(),
  });

export const workingRuleVersionRequestSchema =
  workingRuleContentRequestSchema.extend({
    reason: z.string().min(1),
    base_version_no: z.number().int().min(1),
    summary_confirmed: z.boolean().default(false),
  });

export const workingRuleRestoreVersionRequestSchema = z.object({
  base_version_no: z.number().int().min(1),
  reason: z.string().nullable().optional(),
});

/** A new rule's summary and scope, to find a topic it could extend. */
export const workingRuleSimilarRequestSchema = z.object({
  summary: z.string().min(1),
  scope: z.enum(['organization', 'workspace', 'template']),
  workspace_id: z.string().nullable().optional(),
  template_id: z.string().nullable().optional(),
});

/** A version a member's chat saved in one turn, shown with undo. */
export const workingRuleChatChangeSchema = z.object({
  rule_id: z.string(),
  version_no: z.number().int(),
  summary: z.string(),
  created_at: z.string(),
  can_undo: z.boolean(),
  /** Changed again, archived or undone since. */
  superseded: z.boolean(),
});

export const workingRuleChatChangeListSchema = z.object({
  items: z.array(workingRuleChatChangeSchema),
});

/** The `code` a failed working rule request answers with. */
export const workingRuleErrorCodeSchema = z.enum([
  'not_found',
  'forbidden',
  'invalid',
  'limit_reached',
  'template_limit_reached',
  'version_conflict',
  'summary_unconfirmed',
  'reference_file_invalid',
  'not_archived',
  'archived',
]);

export type WorkingRuleScope = z.infer<typeof workingRuleScopeSchema>;
export type WorkingRule = z.infer<typeof workingRuleSchema>;
export type WorkingRuleVersion = z.infer<typeof workingRuleVersionSchema>;
export type WorkingRuleList = z.infer<typeof workingRuleListSchema>;
export type WorkingRuleVersionList = z.infer<
  typeof workingRuleVersionListSchema
>;
export type WorkingRuleCreateRequest = z.input<
  typeof workingRuleCreateRequestSchema
>;
export type WorkingRuleVersionRequest = z.input<
  typeof workingRuleVersionRequestSchema
>;
export type WorkingRuleRestoreVersionRequest = z.input<
  typeof workingRuleRestoreVersionRequestSchema
>;
export type WorkingRuleSimilarRequest = z.input<
  typeof workingRuleSimilarRequestSchema
>;
export type WorkingRuleChatChange = z.infer<typeof workingRuleChatChangeSchema>;
export type WorkingRuleChatChangeList = z.infer<
  typeof workingRuleChatChangeListSchema
>;
export type WorkingRuleErrorCode = z.infer<typeof workingRuleErrorCodeSchema>;
