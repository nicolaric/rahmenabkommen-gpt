import { z } from 'zod';
import {
  conversationDocumentContextSchema,
  messageCommitmentSchema,
  messageSchema,
  suggestedActionSchema,
  toolWebTraceSchema,
} from '../conversations/conversations.schemas';
import { deltosDraftDeltaSchema } from '../conversations/deltos';

export const chatMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string(),
});

export const chatCompletionRequestSchema = z.object({
  model: z.string(),
  messages: z.array(chatMessageSchema),
  stream: z.boolean().optional(),
  conversation_id: z.string().optional(),
  /** Set when resuming a running answer instead of asking anew. */
  request_id: z.string().optional(),
  workspaceId: z.string().optional(),
  /** The question being edited: the API answers it again in place. */
  replace_message_id: z.string().optional(),
  document_context: conversationDocumentContextSchema.nullable().optional(),
  require_document_sources: z.boolean().optional(),
  // Draft conversation attachments sent with this question.
  attachment_ids: z.array(z.string()).optional(),
});

export type ChatCompletionRequest = z.infer<typeof chatCompletionRequestSchema>;

export const chatCompletionChunkToolCallSchema = z.object({
  index: z.number(),
  id: z.string().optional(),
  type: z.literal('function').optional(),
  function: z
    .object({
      name: z.string().optional(),
      arguments: z.string().optional(),
    })
    .optional(),
});

export type ChatCompletionChunkToolCall = z.infer<
  typeof chatCompletionChunkToolCallSchema
>;

export const clarificationQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  /** Plain text shown above the choices, e.g. the exact change a
   * confirmation would make (openspec manage-yeos-from-chat). */
  details: z.string().nullable().optional(),
  options: z.array(
    z.object({
      label: z.string(),
      description: z.string().nullable().optional(),
    }),
  ),
  multi_select: z.boolean().optional(),
});

export type ClarificationQuestion = z.infer<typeof clarificationQuestionSchema>;

/** Seconds since the request started, sent with status events. */
export const streamTimingsSchema = z.object({
  time_to_first_chunk: z.number().nullable().optional(),
  time_to_first_token: z.number().nullable().optional(),
  response_time: z.number().nullable().optional(),
});

export type StreamTimings = z.infer<typeof streamTimingsSchema>;

/** Fields every trace event may carry. */
const traceEventBase = {
  /** The model turn the event belongs to; groups the thinking panels. */
  block_id: z.string().nullable().optional(),
  timings: streamTimingsSchema.nullable().optional(),
};

const toolTraceFields = {
  ...traceEventBase,
  tool: z.string().optional(),
  tool_call_id: z.string().optional(),
  tool_call_index: z.number().optional(),
  short_description: z.string().optional(),
  details: z.unknown().optional(),
  summary: z.string().optional(),
  /** A delegation's short name and full brief, as the agent wrote them. */
  subagent_title: z.string().optional(),
  subagent_task: z.string().optional(),
};

/**
 * What the agent did while answering, streamed in `delta.trace_events` for
 * the thinking panel. The API passes the worker's events through, so fields
 * are loose and events of other types may arrive; they are kept but shown
 * nowhere.
 */
export const streamTraceEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('status'),
    ...traceEventBase,
    status: z.string(),
    message: z.string().nullable().optional(),
    details: z.unknown().optional(),
  }),
  z.object({
    type: z.literal('reasoning'),
    ...traceEventBase,
    content: z.string(),
  }),
  z.object({
    type: z.literal('tool_start'),
    ...toolTraceFields,
    /** `tool_call`: built from the streamed tool call, not the worker. */
    source: z.literal('tool_call').optional(),
  }),
  z.object({
    type: z.literal('tool_end'),
    ...toolTraceFields,
    status: z.string().optional(),
    result: z.unknown().optional(),
    code: z.string().optional(),
    input: z.unknown().optional(),
  }),
  /**
   * A tool step inside a delegated run: `start` when the sub-agent calls the
   * tool, `end` when it returns. Belongs to the delegation whose
   * `tool_call_id` is `parent_tool_call_id`.
   */
  z.object({
    type: z.literal('subagent_step'),
    ...traceEventBase,
    parent_tool_call_id: z.string().optional(),
    tool_call_id: z.string().optional(),
    tool: z.string().optional(),
    phase: z.enum(['start', 'end']).optional(),
    short_description: z.string().nullable().optional(),
    status: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal('bash_output'),
    ...traceEventBase,
    line: z.string().optional(),
    output: z.string().optional(),
    data: z.string().optional(),
  }),
  z.object({
    type: z.literal('retrieval_info'),
    ...traceEventBase,
    queries: z.union([z.array(z.string()), z.string()]).optional(),
    vector_alpha: z.number().nullable().optional(),
    avg_score: z.number().nullable().optional(),
    count: z.number().nullable().optional(),
    top_sources: z.array(z.unknown()).optional(),
  }),
  z.object({
    type: z.literal('fetch_section_info'),
    ...traceEventBase,
    file_filter: z.string().nullable().optional(),
    added_chunks: z.number().nullable().optional(),
    status: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal('context_check_info'),
    ...traceEventBase,
    status: z.string().nullable().optional(),
    gaps: z.array(z.string()).optional(),
  }),
  z.object({
    type: z.literal('plan_info'),
    ...traceEventBase,
    plan_summary: z.string().nullable().optional(),
    checklist: z.array(z.string()).optional(),
    checklist_step_index: z.number().nullable().optional(),
    checklist_current_step: z.string().nullable().optional(),
    task_graph_length: z.number().nullable().optional(),
  }),
  z.object({
    type: z.literal('subagent_results'),
    ...traceEventBase,
    summary: z.string().nullable().optional(),
    results: z
      .array(
        z.object({
          question: z.string().optional(),
          retrieved_count: z.number().nullable().optional(),
          queries: z.array(z.string()).optional(),
        }),
      )
      .optional(),
  }),
  z.object({
    type: z.literal('webfetch_info'),
    ...traceEventBase,
    url: z.string().nullable().optional(),
    bytes: z.number().nullable().optional(),
    status: z.string(),
    content_type: z.string().nullable().optional(),
    request_preview: z.string().nullable().optional(),
    response_preview: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal('external_tool_info'),
    ...traceEventBase,
    tool_name: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
    bytes: z.number().nullable().optional(),
    status: z.string(),
    request_preview: z.string().nullable().optional(),
    response_preview: z.string().nullable().optional(),
  }),
]);

export type StreamTraceEvent = z.infer<typeof streamTraceEventSchema>;

export const chatCompletionChunkDeltaSchema = z.object({
  block_id: z.string().nullable().optional(),
  /**
   * The model call behind this block was abandoned and is being repeated (on
   * the backup model): drop the block's text and reasoning received so far.
   */
  discard_block_id: z.string().nullable().optional(),
  role: z.string().optional(),
  content: z.string().nullable().optional(),
  reasoning_content: z.string().nullable().optional(),
  tool_calls: z.array(chatCompletionChunkToolCallSchema).optional(),
  title: z.string().optional(),
  sources: messageSchema.shape.sources.optional(),
  citations: messageSchema.shape.citations,
  brain_citations: messageSchema.shape.brain_citations,
  tool_web_traces: z.array(toolWebTraceSchema).optional(),
  generated_attachments: messageSchema.shape.generated_attachments,
  deltos: messageSchema.shape.deltos,
  deltos_draft: deltosDraftDeltaSchema.optional(),
  document_context: conversationDocumentContextSchema.nullable().optional(),
  trace_events: z.array(streamTraceEventSchema).optional(),
  /** The persisted id of the message being answered. */
  message_id: z.string().optional(),
  suggested_actions: z.array(suggestedActionSchema).optional(),
  follow_up_questions: z.array(z.string()).optional(),
  clarification_form: z
    .object({ questions: z.array(clarificationQuestionSchema) })
    .optional(),
  // A task the answer just saved, for its card under the answer.
  commitment_card: messageCommitmentSchema.optional(),
  /** Final chunk only: the model that wrote the answer (`model` is `yeos`). */
  effective_model: z.string().optional(),
  model_fallback: z.boolean().optional(),
  model_fallback_reason: z.string().nullable().optional(),
});

export type ChatCompletionChunkDelta = z.infer<
  typeof chatCompletionChunkDeltaSchema
>;

export const chatCompletionChunkSchema = z.object({
  id: z.string(),
  object: z.literal('chat.completion.chunk'),
  created: z.number(),
  model: z.string(),
  choices: z.array(
    z.object({
      index: z.number(),
      delta: chatCompletionChunkDeltaSchema,
      finish_reason: z.string().nullable().optional(),
    }),
  ),
  conversation_id: z.string().optional(),
});

export type ChatCompletionChunk = z.infer<typeof chatCompletionChunkSchema>;
