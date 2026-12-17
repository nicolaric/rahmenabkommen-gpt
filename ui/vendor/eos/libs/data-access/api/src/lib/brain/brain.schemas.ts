import { z } from 'zod';

export const brainItemTypeSchema = z.enum([
  'signal',
  'decision',
  'knowledge_gap',
  'initiative',
  'deliverable',
  'outcome',
]);

export const brainDocumentEvidenceSummarySchema = z.object({
  id: z.string().uuid(),
  source_document_id: z.string().uuid(),
  source_document_version: z.number().int().positive(),
  source_content_hash: z.string(),
  source_name: z.string(),
  source_url: z.string().nullable().optional(),
  location_metadata: z.record(z.string(), z.unknown()).default({}),
  citation_metadata: z.record(z.string(), z.unknown()).default({}),
  retrieval_score: z.number(),
  retrieved_at: z.string(),
});

export type BrainDocumentEvidenceSummary = z.infer<
  typeof brainDocumentEvidenceSummarySchema
>;

export const brainRetrievalAttemptSchema = z.object({
  id: z.string().uuid(),
  conversation_signal_id: z.string().uuid(),
  status: z.enum(['pending', 'completed', 'no_result', 'truncated', 'failed']),
  result_count: z.number().int().nonnegative(),
  truncated: z.boolean(),
  limitations: z.array(z.string()).default([]),
  error_code: z.string().nullable().optional(),
  retry_count: z.number().int().nonnegative(),
  updated_at: z.string(),
});

export type BrainRetrievalAttempt = z.infer<typeof brainRetrievalAttemptSchema>;

/** A member or synced-source person who said or uploaded a Brain item's source. */
export const brainItemPersonSchema = z.object({
  kind: z.enum(['member', 'external']),
  id: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  deleted: z.boolean().default(false),
});

export type BrainItemPerson = z.infer<typeof brainItemPersonSchema>;

export const brainItemSourceSchema = z.object({
  kind: z.enum(['conversation', 'document', 'generated']),
  id: z.string().uuid().nullable().optional(),
  label: z.string().nullable().optional(),
});

export type BrainItemSource = z.infer<typeof brainItemSourceSchema>;

/** The other side of "a newer statement replaced an older one". */
export const brainStatementLinkSchema = z.object({
  signal_id: z.string().uuid(),
  summary: z.string(),
  superseded_at: z.string().nullable().optional(),
  /** The relationship to reverse to make the older statement current again. */
  impact_id: z.string().uuid().nullable().optional(),
});

export type BrainStatementLink = z.infer<typeof brainStatementLinkSchema>;

export const brainItemSchema = z.object({
  id: z.string().uuid(),
  item_type: brainItemTypeSchema,
  title: z.string(),
  summary: z.string(),
  status: z.string(),
  signal_kind: z
    .enum([
      'decision',
      'commitment',
      'stated_fact',
      'outcome_observation',
      'open_question',
      'potential_learning',
      'contradiction_signal',
    ])
    .nullable()
    .optional(),
  subject: z.string().nullable().optional(),
  evidence_quote: z.string().nullable().optional(),
  created_by: brainItemPersonSchema.nullable().optional(),
  source: brainItemSourceSchema.nullable().optional(),
  organization_id: z.string().uuid(),
  workspace_id: z.string().uuid().nullable(),
  source_id: z.string().nullable().optional(),
  generated: z.boolean().default(false),
  generation_metadata: z.record(z.string(), z.unknown()).default({}),
  related_ids: z.record(z.string(), z.string().uuid()).default({}),
  document_evidence: brainDocumentEvidenceSummarySchema.array().default([]),
  limitations: z.array(z.string()).default([]),
  status_detail: z.string().nullable().default(null),
  /** A superseded statement: the newer one that replaced it. */
  replaced_by: brainStatementLinkSchema.nullable().optional(),
  /** A current statement: the older ones it replaced. */
  replaces: brainStatementLinkSchema.array().optional(),
  updated_at: z.string(),
});

export type BrainItem = z.infer<typeof brainItemSchema>;

export const brainAttentionReasonCodeSchema = z.enum([
  'unresolved_question',
  'processing_failed',
  'signal_linked',
  'signal_impact',
  'limitation',
]);

export type BrainAttentionReasonCode = z.infer<
  typeof brainAttentionReasonCodeSchema
>;

export const brainAttentionSchema = z.object({
  id: z.string().uuid(),
  item_type: brainItemTypeSchema,
  title: z.string(),
  reason_code: brainAttentionReasonCodeSchema,
  reason: z.string().nullable().optional(),
  status: z.string(),
  workspace_id: z.string().uuid().nullable(),
  related_ids: z.record(z.string(), z.string().uuid()).default({}),
  updated_at: z.string(),
});

export type BrainAttention = z.infer<typeof brainAttentionSchema>;

export const brainOverviewSchema = z.object({
  brain_enabled: z.boolean(),
  /** Items per type under every filter except the type itself. */
  counts: z.record(z.string(), z.number().int().nonnegative()),
  /** Items matching all filters; `items` is one page of them. */
  total: z.number().int().nonnegative().default(0),
  attention: brainAttentionSchema.array(),
  attention_total: z.number().int().nonnegative().default(0),
  /** Full records for attention rows whose item is on a later page. */
  attention_items: brainItemSchema.array().default([]),
  items: brainItemSchema.array(),
  /** Everyone who created an item under the other filters. */
  creators: brainItemPersonSchema.array().default([]),
  next_cursor: z.string().nullable(),
});

export type BrainOverview = z.infer<typeof brainOverviewSchema>;

export const brainExportJobSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['queued', 'generating', 'ready', 'failed', 'expired']),
  created_at: z.string(),
  generated_at: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
});

export type BrainExportJob = z.infer<typeof brainExportJobSchema>;

export const brainImpactSchema = z.object({
  id: z.string().uuid(),
  organization_id: z.string().uuid(),
  workspace_id: z.string().uuid().nullable(),
  source_signal_id: z.string().uuid(),
  target_type: z.string(),
  target_id: z.string(),
  relationship_type: z.string(),
  status: z.string(),
  confidence: z.number().min(0).max(1),
  rationale: z.string().nullable(),
  effective_at: z.string().nullable(),
  reconciliation_version: z.string(),
  actor_type: z.string(),
  actor_identity_id: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_at: z.string(),
  updated_at: z.string(),
});

export type BrainImpact = z.infer<typeof brainImpactSchema>;

export const brainImpactMaintenanceRequestSchema = z.object({
  status: z.enum(['dismissed', 'reversed']),
  note: z.string().max(10_000).nullable().optional(),
});

export type BrainImpactMaintenanceRequest = z.infer<
  typeof brainImpactMaintenanceRequestSchema
>;

export const brainHealthCategorySchema = z.enum([
  'stale_evidence',
  'evidence_shortfall',
  'contradiction',
  'duplicate_signal',
  'pipeline_failure',
  'source_changed',
  'outdated_document',
]);

export const brainHealthSeveritySchema = z.enum([
  'low',
  'medium',
  'high',
  'critical',
]);

export const brainHealthFindingStatusSchema = z.enum([
  'open',
  'snoozed',
  'dismissed',
  'resolved',
]);

export const brainHealthActionSchema = z.enum([
  'inspect',
  'retry',
  'resolve_gap',
  'review_contradiction',
  'review_duplicate',
  'maintain_signal',
  'maintain_decision',
  'update_document',
]);

export const brainHealthScanStatusSchema = z.enum([
  'pending',
  'running',
  'completed',
  'partial',
  'failed',
]);

export const brainHealthReferenceSchema = z.object({
  object_type: z.string(),
  object_id: z.string().uuid(),
  workspace_id: z.string().uuid().nullable(),
  label: z.string().optional(),
});

export const brainHealthLifecycleSchema = z.object({
  id: z.string().uuid(),
  previous_status: z.string().nullable().optional(),
  status: z.string(),
  action: z.string(),
  rationale: z.string().nullable().optional(),
  acted_by: z.string().nullable().optional(),
  created_at: z.string(),
});

export const brainHealthFindingSchema = z.object({
  id: z.string().uuid(),
  category: brainHealthCategorySchema,
  status: brainHealthFindingStatusSchema,
  severity: brainHealthSeveritySchema,
  confidence: z.number().min(0).max(1),
  title: z.string(),
  explanation: z.string(),
  suggested_action: brainHealthActionSchema.nullable(),
  detector_version: z.string(),
  fingerprint: z.string(),
  references: brainHealthReferenceSchema.array().default([]),
  evidence: z.record(z.string(), z.unknown()).array().default([]),
  limitations: z.array(z.string()).default([]),
  first_seen_at: z.string(),
  last_seen_at: z.string(),
  snoozed_until: z.string().nullable().optional(),
  resolved_at: z.string().nullable().optional(),
  updated_at: z.string(),
  lifecycle_history: brainHealthLifecycleSchema.array().default([]),
});

export type BrainHealthFinding = z.infer<typeof brainHealthFindingSchema>;

export const brainHealthMetricsSchema = z.object({
  open_findings: z.number().int().nonnegative(),
  by_category: z.record(z.string(), z.number().int().nonnegative()),
  by_severity: z.record(z.string(), z.number().int().nonnegative()),
});

export const brainHealthDetectorSchema = z.object({
  status: z.enum(['pending', 'running', 'completed', 'partial', 'failed']),
  findings_seen: z.number().int().nonnegative(),
  limitation: z.string().nullable().optional(),
  completed_at: z.string().nullable().optional(),
});

export const brainHealthScanSchema = z.object({
  id: z.string().uuid().nullable(),
  status: brainHealthScanStatusSchema,
  requested_at: z.string().nullable().optional(),
  completed_at: z.string().nullable().optional(),
  last_scan_at: z.string().nullable().optional(),
  detectors: z.record(z.string(), brainHealthDetectorSchema).default({}),
  limitation: z.string().nullable().optional(),
});

// What the Brain has read of a document.
export const brainDocumentCoverageStateSchema = z.enum([
  'current',
  'outdated',
  'waiting',
  'waiting_budget',
  'skipped',
  'failed',
]);

export const brainDocumentSourceCoverageSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  kind: z.string(),
  status: z.string(),
  workspace_id: z.string().uuid().nullable().optional(),
  last_synced_at: z.string().nullable().optional(),
  last_error: z.string().nullable().optional(),
  failed_items: z.number().int().nonnegative().default(0),
});

export const brainDocumentCoverageSchema = z.object({
  total: z.number().int().nonnegative(),
  // Only the states that occur are present.
  by_state: z
    .partialRecord(
      brainDocumentCoverageStateSchema,
      z.number().int().nonnegative(),
    )
    .default({}),
  skipped_by_reason: z
    .record(z.string(), z.number().int().nonnegative())
    .default({}),
  sources: brainDocumentSourceCoverageSchema.array().default([]),
});

export const brainDocumentCoverageItemSchema = z.object({
  file_id: z.string().uuid(),
  name: z.string(),
  file_type: z.string().nullable().optional(),
  workspace_id: z.string().uuid().nullable().optional(),
  state: brainDocumentCoverageStateSchema,
  version: z.number().int(),
  extracted_version: z.number().int().nullable().optional(),
  skip_reason: z.string().nullable().optional(),
  last_error: z.string().nullable().optional(),
  queued_at: z.string().nullable().optional(),
  extracted_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

export const brainDocumentCoverageListSchema = z.object({
  state: brainDocumentCoverageStateSchema.nullable().optional(),
  items: brainDocumentCoverageItemSchema.array(),
  next_cursor: z.string().nullable(),
});

export type BrainDocumentCoverageState = z.infer<
  typeof brainDocumentCoverageStateSchema
>;
export type BrainDocumentCoverage = z.infer<typeof brainDocumentCoverageSchema>;
export type BrainDocumentSourceCoverage = z.infer<
  typeof brainDocumentSourceCoverageSchema
>;
export type BrainDocumentCoverageItem = z.infer<
  typeof brainDocumentCoverageItemSchema
>;
export type BrainDocumentCoverageList = z.infer<
  typeof brainDocumentCoverageListSchema
>;

export const brainHealthOverviewSchema = z.object({
  brain_enabled: z.boolean(),
  workspace_id: z.string().uuid().nullable(),
  metrics: brainHealthMetricsSchema,
  scan: brainHealthScanSchema,
  findings: brainHealthFindingSchema.array(),
  next_cursor: z.string().nullable(),
  documents: brainDocumentCoverageSchema.nullable().optional(),
});

export type BrainHealthOverview = z.infer<typeof brainHealthOverviewSchema>;
export type BrainHealthMetrics = z.infer<typeof brainHealthMetricsSchema>;
export type BrainHealthScan = z.infer<typeof brainHealthScanSchema>;

export const brainHealthLifecycleRequestSchema = z.object({
  status: z.enum(['snoozed', 'dismissed', 'resolved']),
  rationale: z.string().max(2_000).nullable().optional(),
});

export type BrainHealthLifecycleRequest = z.infer<
  typeof brainHealthLifecycleRequestSchema
>;

export const brainHealthRefreshResponseSchema = z.object({
  scan_id: z.string().uuid(),
  status: brainHealthScanStatusSchema,
});

export type BrainHealthRefreshResponse = z.infer<
  typeof brainHealthRefreshResponseSchema
>;

export const brainTimelineSchema = z.object({
  root: brainItemSchema,
  timeline: brainItemSchema.array(),
});

export type BrainTimeline = z.infer<typeof brainTimelineSchema>;

export const brainMaintenanceRequestSchema = z.object({
  status: z.string().min(1).max(32),
  resolution_summary: z.string().max(10_000).nullable().optional(),
});

export type BrainMaintenanceRequest = z.infer<
  typeof brainMaintenanceRequestSchema
>;

export const knowledgeGapInvestigationSchema = z.object({
  conversation_id: z.string().uuid(),
  knowledge_gap_id: z.string().uuid(),
  workspace_id: z.string().uuid().nullable(),
});

export type KnowledgeGapInvestigation = z.infer<
  typeof knowledgeGapInvestigationSchema
>;
