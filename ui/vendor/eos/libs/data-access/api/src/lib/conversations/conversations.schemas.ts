import { z } from 'zod';
import { deltosDraftSchema, messageDeltosSchema } from './deltos';
import { conversationAttachmentSchema } from '../conversation-attachments/conversation-attachments.schemas';

export const toolWebTraceSchema = z.object({
  kind: z.enum(['tool', 'web']),
  status: z.string(),
  tool_name: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  request_preview: z.string().nullable().optional(),
  response_preview: z.string().nullable().optional(),
  content_type: z.string().nullable().optional(),
  bytes: z.number().nullable().optional(),
});

export const conversationCancelResponseSchema = z.object({
  status: z.string(),
  request_id: z.string(),
});

export const conversationDocumentContextScopeSchema = z.enum([
  'default',
  'selected',
  'tagged',
]);

export const conversationDocumentContextSchema = z.object({
  scope: conversationDocumentContextScopeSchema,
  document_ids: z.array(z.string()),
  document_tags: z.array(z.string()),
});

export type ConversationDocumentContext = z.infer<
  typeof conversationDocumentContextSchema
>;

export const organizationWelcomeInitializationResponseSchema = z.object({
  conversation_id: z.string().nullable(),
  message_id: z.string().nullable(),
});

export type OrganizationWelcomeInitializationResponse = z.infer<
  typeof organizationWelcomeInitializationResponseSchema
>;

export type ConversationCancelResponse = z.infer<
  typeof conversationCancelResponseSchema
> & {
  [key: string]: unknown;
};

export const suggestedActionSchema = z.object({
  id: z.enum(['upload_documents', 'create_agent', 'enable_web_access']),
  label: z.string(),
});

export type SuggestedAction = z.infer<typeof suggestedActionSchema>;

export const generatedAttachmentSchema = z.object({
  artifact_id: z.string(),
  filename: z.string(),
  mime_type: z.string(),
  format: z.enum(['docx', 'pdf', 'xlsx', 'png', 'jpg', 'webp']),
  status: z.enum(['ready', 'pending', 'failed']),
  download_path: z.string(),
});

export type GeneratedAttachment = z.infer<typeof generatedAttachmentSchema>;

/** A document yeos made in a conversation the caller sees. */
export const createdDocumentSchema = z.object({
  artifact_id: z.string(),
  filename: z.string(),
  mime_type: z.string(),
  format: z.enum(['docx', 'pdf', 'xlsx']),
  created_at: z.string(),
  conversation_id: z.string(),
  conversation_title: z.string().nullable().optional(),
  download_path: z.string(),
});

export type CreatedDocument = z.infer<typeof createdDocumentSchema>;

export const createdDocumentListResponseSchema = z.object({
  data: z.array(createdDocumentSchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

export type CreatedDocumentListResponse = z.infer<
  typeof createdDocumentListResponseSchema
>;

/** A task (commitment) an answer saved, with its current status. */
export const messageCommitmentSchema = z.object({
  id: z.string(),
  title: z.string(),
  details: z.string().nullable().optional(),
  number: z.number().int().nullable().optional(),
  status: z.enum([
    'suggested',
    'open',
    'in_progress',
    'blocked',
    'in_review',
    'done',
    'dismissed',
  ]),
  priority: z
    .enum(['none', 'low', 'medium', 'high', 'urgent'])
    .optional()
    .default('none'),
  due_at: z.string().nullable().optional(),
  is_overdue: z.boolean().optional(),
  labels: z.array(z.string()).optional().default([]),
});

export type MessageCommitment = z.infer<typeof messageCommitmentSchema>;

/** The report a task run wrote: its answer in the task's conversation. */
export const messageRunReportSchema = z.object({
  run_id: z.string(),
  message_id: z.string(),
  conversation_id: z.string(),
  title: z.string().nullable(),
  excerpt: z.string(),
  reading_minutes: z.number(),
});

export type MessageRunReport = z.infer<typeof messageRunReportSchema>;

export const messageSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string().nullable(),
  message_kind: z
    .enum([
      'organization_welcome',
      'task_update',
      'agent_finding',
      'event_limit_notice',
      'chat_action_result',
    ])
    .nullable()
    .optional(),
  /** The yeos task the message is about: the answer that saved it, or a run note. */
  task_id: z.string().nullable().optional(),
  /** On a run's note: the report that run wrote, opened as an article. */
  report: messageRunReportSchema.nullable().optional(),
  timestamp: z.string(),
  sources: z.array(
    z.object({
      score: z.number(),
      file_id: z.string(),
      snippet: z.string(),
      page_numbers: z.array(z.number()),
      source: z.string().nullable().optional(),
      source_url: z.string().nullable().optional(),
      source_provider: z.string().nullable().optional(),
      file_type: z.string().nullable().optional(),
      fileType: z.string().nullable().optional(),
      sheet_name: z.string().nullable().optional(),
      table_id: z.string().nullable().optional(),
      row_start: z.number().nullable().optional(),
      row_end: z.number().nullable().optional(),
      column_names: z.string().nullable().optional(),
      table_declared: z.string().nullable().optional(),
    }),
  ),
  rating: z.number().nullable(),
  feedback_text: z.string().nullable().optional(),
  agent_id: z.string().nullable(),
  // Who asked; set in shared yeos conversations, where several members write.
  author_identity_id: z.string().nullish(),
  author_name: z.string().nullish(),
  tool_web_traces: z.array(toolWebTraceSchema).optional().default([]),
  // Older persisted messages and optimistic stream messages may not include
  // this field yet. Callers should treat an omitted value as an empty list.
  generated_attachments: z.array(generatedAttachmentSchema).optional(),
  // deltos this answer made or changed; shown as cards that open them.
  deltos: z.array(messageDeltosSchema).optional(),
  // deltos this answer is still writing; only while it streams.
  deltos_drafts: z.array(deltosDraftSchema).optional(),
  suggested_actions: z.array(suggestedActionSchema).optional(),
  // Tasks this answer saved; shown as cards under it.
  commitments: z.array(messageCommitmentSchema).optional(),
  brain_citations: z.array(z.record(z.string(), z.any())).optional(),
  document_context: conversationDocumentContextSchema.nullable().optional(),
  // Files sent with this question. Older messages and optimistic stream
  // messages may omit it; treat that as an empty list.
  attachments: z.array(conversationAttachmentSchema).optional(),
  citations: z
    .array(
      z
        .object({
          display_ref: z.string(),
          // Web pages have a source_url instead of a file.
          file_id: z.string().optional().nullable(),
          chunk_id: z.string().optional().nullable(),
          source_id: z.string().optional(),
          snippet: z.string().optional(),
          page_numbers: z.array(z.number()).optional(),
          score: z.number().optional(),
          source: z.string().optional().nullable(),
          source_url: z.string().optional().nullable(),
          source_provider: z.string().optional().nullable(),
          favicon_url: z.string().optional().nullable(),
          document_name: z.string().optional().nullable(),
          content_type: z.string().optional(),
          image_id: z.string().optional(),
          image_s3_key: z.string().optional(),
        })
        .passthrough(),
    )
    .optional(),
});

export type Message = z.infer<typeof messageSchema>;

/**
 * A question with no answer yet: the optimistic message of a stream, before
 * the API has saved anything.
 */
export function createEmptyMessage(
  fields: Pick<Message, 'id' | 'question'> & Partial<Message>,
): Message {
  return {
    answer: '',
    timestamp: new Date().toISOString(),
    sources: [],
    citations: [],
    brain_citations: [],
    tool_web_traces: [],
    generated_attachments: [],
    suggested_actions: [],
    attachments: [],
    document_context: null,
    rating: null,
    agent_id: null,
    ...fields,
  };
}

/** Work a task's run assigned to an agent, with its read-only conversation. */
export const assignedRunSchema = z.object({
  id: z.string(),
  parent_run_id: z.string(),
  conversation_id: z.string(),
  /** The agent's name, or "yeos". */
  agent: z.string(),
  status: z.string(),
  /** The assigned task, as one shortened line. */
  task: z.string(),
  created_at: z.string(),
});
export type AssignedRun = z.infer<typeof assignedRunSchema>;

export const conversationListConversationSchema = z.object({
  id: z.string(),
  title: z.string().nullish(),
  workspace_id: z.string().nullish(),
  last_message_preview: z.string().nullish(),
  message_count: z.number(),
  updated_at: z.string(),
  created_at: z.string(),
  pinned: z.boolean().optional().default(false),
  /** yeos tasks set up from this conversation. */
  task_count: z.number().optional(),
  // Shared conversations: the yeos inbox and task conversations belong to the
  // whole scope, a group to its creator and the members they added.
  yeos_kind: z.enum(['inbox', 'task', 'group']).nullish(),
  // The current user owns it; for a group conversation, they started it.
  owned: z.boolean().optional(),
  // The other people in a group conversation, its creator first.
  participants: z
    .array(z.object({ identity_id: z.string(), name: z.string().nullish() }))
    .optional(),
  // The latest work its tasks' runs assigned to agents, newest first.
  assigned_runs: z.array(assignedRunSchema).optional(),
});

export type ConversationListConversation = z.infer<
  typeof conversationListConversationSchema
>;

export const conversationUpdateResponseSchema = z.object({
  id: z.string(),
  title: z.string().nullish(),
  pinned: z.boolean(),
});

export type ConversationUpdateResponse = z.infer<
  typeof conversationUpdateResponseSchema
>;

export const groupConversationCreateResponseSchema = z.object({
  id: z.string(),
  title: z.string().nullish(),
  workspace_id: z.string().nullish(),
  yeos_kind: z.literal('group'),
  member_identity_ids: z.array(z.string()),
});

export type GroupConversationCreateResponse = z.infer<
  typeof groupConversationCreateResponseSchema
>;

// Someone who can be added to a group conversation in the current scope.
export const groupCandidateSchema = z.object({
  identity_id: z.string(),
  name: z.string().nullish(),
  email: z.string().nullish(),
});

export type GroupCandidate = z.infer<typeof groupCandidateSchema>;

export const groupCandidateListResponseSchema = z.object({
  data: z.array(groupCandidateSchema),
});

export type GroupCandidateListResponse = z.infer<
  typeof groupCandidateListResponseSchema
>;

export const conversationListResponseSchema = z.object({
  limit: z.number(),
  offset: z.number(),
  total: z.number(),
  data: z.array(conversationListConversationSchema),
});

export type ConversationListResponse = z.infer<
  typeof conversationListResponseSchema
>;

export const conversationResponseSchema = z.object({
  document_context: conversationDocumentContextSchema
    .optional()
    .default({ scope: 'default', document_ids: [], document_tags: [] }),
  knowledge_gap_context: z
    .object({
      gap_id: z.string(),
      question: z.string(),
      investigation_prompt: z.string(),
      kind: z.string(),
      sources: z
        .array(z.object({ source_type: z.string(), source_id: z.string() }))
        .default([]),
    })
    .nullable()
    .optional()
    .default(null),
  messages: z.array(messageSchema),
  created_at: z.string(),
  id: z.string(),
  message_count: z.number(),
  updated_at: z.string(),
  // Null for the yeos inbox and task conversations, which have no owner; a
  // group conversation is owned by the member who started it.
  user_id: z.string().nullable(),
  // 'subtask': the read-only conversation of work a task's run assigned.
  yeos_kind: z.enum(['inbox', 'task', 'group', 'subtask']).nullish(),
  is_streaming: z.boolean(),
  /** An approved chat action still runs; its follow-up answer comes next. */
  awaiting_chat_action: z.boolean().optional(),
  streaming_request_id: z.string().nullable(),
  streaming_replace_message_id: z.string().nullable().optional(),
  /** The question being answered while it streams, before it is saved. */
  streaming_question: z.string().nullable().optional(),
});

export type ConversationResponse = z.infer<typeof conversationResponseSchema>;

export const conversationDeleteResponseSchema = z.object({
  status: z.string(),
  conversation_id: z.string(),
});

export type ConversationDeleteResponse = z.infer<
  typeof conversationDeleteResponseSchema
>;

// The yeos tasks of a conversation: the task whose shared conversation it is,
// and tasks set up from it in chat.
export const conversationTaskTriggerSchema = z.object({
  type: z.string(),
  cron: z.string().nullable().optional(),
  timezone: z.string().nullable().optional(),
  event_type: z.string().nullable().optional(),
  filters: z.record(z.string(), z.unknown()).default({}),
});
export type ConversationTaskTrigger = z.infer<
  typeof conversationTaskTriggerSchema
>;

export const conversationTaskFindingSchema = z.object({
  /** `duplicate`: it repeated an earlier finding and notified nobody. */
  decision: z.enum(['notified', 'duplicate']),
  recipient_count: z.number(),
});
export type ConversationTaskFinding = z.infer<
  typeof conversationTaskFindingSchema
>;

export const conversationTaskRunSchema = z.object({
  id: z.string(),
  status: z.string(),
  trigger_type: z.string(),
  created_at: z.string(),
  finished_at: z.string().nullable(),
  /** The start of the run's final answer, as plain text. */
  summary: z.string().nullable(),
  /** The findings the run reported, and whether they notified anyone. */
  findings: z.array(conversationTaskFindingSchema).optional(),
  /** Work the run assigned to agents, in assignment order. */
  assigned: z.array(assignedRunSchema).optional(),
});
export type ConversationTaskRun = z.infer<typeof conversationTaskRunSchema>;

export const conversationTaskSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['active', 'paused', 'completed']),
  relation: z.enum(['task', 'origin']),
  instruction: z.string(),
  triggers: z.array(conversationTaskTriggerSchema),
  findings_only: z.boolean(),
  approval_policy: z.string(),
  task_conversation_id: z.string().nullable(),
  last_run_at: z.string().nullable(),
  next_run_at: z.string().nullable(),
  current_run_status: z
    .enum(['queued', 'running', 'waiting', 'approval_required'])
    .nullable(),
  /** The current member may pause, resume, run or cancel the task. */
  can_manage: z.boolean().optional(),
  /** The latest runs, newest first. */
  recent_runs: z.array(conversationTaskRunSchema).optional(),
  /** The current member created the task and gets its findings anyway. */
  is_creator: z.boolean().optional(),
  /** A task yeos keeps itself (the workspace watcher); not run by hand. */
  builtin: z.boolean().optional(),
  /** The current member follows the task, and how many members do. */
  following: z.boolean().optional(),
  follower_count: z.number().optional(),
  /** The agent the task runs as; none for tasks set up in chat (yeos). */
  agent_id: z.string().nullable().optional(),
  agent_name: z.string().nullable().optional(),
});
export type ConversationTask = z.infer<typeof conversationTaskSchema>;

export const conversationTaskActionSchema = z.enum([
  'pause',
  'resume',
  'cancel',
  'run',
  'follow',
  'unfollow',
]);
export type ConversationTaskAction = z.infer<
  typeof conversationTaskActionSchema
>;

export const conversationTaskActionRequestSchema = z.object({
  action: conversationTaskActionSchema,
});

export const conversationTaskActionResponseSchema = z.object({
  result: z.enum(['changed', 'unchanged', 'started']),
});
export type ConversationTaskActionResponse = z.infer<
  typeof conversationTaskActionResponseSchema
>;

export const conversationTaskListResponseSchema = z.object({
  data: z.array(conversationTaskSchema),
});
export type ConversationTaskListResponse = z.infer<
  typeof conversationTaskListResponseSchema
>;

export const messageRatingRequestSchema = z.object({
  rating: z.union([z.literal(1), z.literal(-1)]),
  feedback_text: z.string().max(2000).nullable(),
});

export type MessageRatingRequest = z.infer<typeof messageRatingRequestSchema>;
