import {
  createEmptyMessage,
  type ChatCompletionChunk,
  type ChatCompletionChunkToolCall,
  type ClarificationQuestion,
  type ConversationAttachment,
  type ConversationDocumentContext,
  type DeltosDraft,
  type DeltosDraftDelta,
  type Message,
  type StreamTimings,
  type StreamTraceEvent,
} from '@yeos/data-access/api';
import type en from '../../locales/en';

export type ConversationStreamMessage = Message & {
  /** Named by the agent the answer was routed to, while it streams. */
  agent_name?: string | null;
  /**
   * The request a streamed message was asked with. It keeps the message's
   * place in the list while its id becomes the saved one.
   */
  renderKey?: string;
};

export type ConversationOutputBlock =
  | { type: 'text'; id: string; text: string }
  | {
      type: 'tool_call';
      id: string;
      name: string;
      status: 'pending' | 'running' | 'completed' | 'failed';
      args?: unknown;
      result?: unknown;
      summary?: string;
      toolCallIndex?: number;
    };

/** The `chatKit` key that labels a stream status. */
export type StreamStatusKey = `state.${keyof typeof en.state}`;

const STREAM_STATUS_KEYS: Record<string, StreamStatusKey> = {
  preparing: 'state.preparing',
  planning: 'state.planning',
  selecting_agent: 'state.selecting_agent',
  retrieving: 'state.retrieving',
  retrieved: 'state.retrieved',
  checking_context: 'state.checking_context',
  generating: 'state.generating',
  waiting_clarification: 'state.waiting_clarification',
  no_results: 'state.no_results',
  condensing: 'state.condensing',
  regenerating: 'state.regenerating',
};

/**
 * Why a stream stopped early: `reconnecting` while it retries after a dropped
 * connection, `connectionLost` once it gave up, `rejected` when the API
 * refused the request (e.g. 402 at the plan limit).
 */
export type StreamError =
  | { kind: 'reconnecting' }
  | { kind: 'connectionLost'; message: string | null }
  | { kind: 'rejected'; status: number; message: string };

export type OpenAIConversationStreamState = {
  /** The conversation, or a temporary key until the API names it. */
  conversationId: string;
  organizationId?: string;
  workspaceId?: string;
  /** The id the client chose for this question. */
  requestId: string;
  /**
   * The API's id for the running answer, read from the chunk ids. The answer
   * is saved under it, and cancelling and resuming need it.
   */
  serverRequestId: string | null;
  replaceMessageId?: string;
  messageId?: string;
  isStreaming: boolean;
  isCancelling: boolean;
  statusKey: StreamStatusKey | null;
  statusMessage: string | null;
  statusTimings: StreamTimings | null;
  message: ConversationStreamMessage | null;
  outputBlocksByMessageId: Record<string, ConversationOutputBlock[]>;
  traceEventsByMessageId: Record<string, StreamTraceEvent[]>;
  completedAt: number | null;
  preview: string | null;
  unread: boolean;
  error: StreamError | null;
  /**
   * Set when resuming a running answer found it already over (the API no
   * longer knows the request): nothing more will stream, and the saved
   * conversation shows how it ended, so the page reloads it.
   */
  streamGone: boolean;
  title: string | null;
  serverConversationId: string | null;
  /** Suggested next questions for this answer; never persisted. */
  followUpQuestions: string[];
  /** Multiple-choice questions the agent asked back; never persisted. */
  clarificationQuestions: ClarificationQuestion[];
};

export type NewStreamOptions = {
  conversationId: string;
  organizationId?: string;
  workspaceId?: string;
  requestId: string;
  replaceMessageId?: string;
  initialQuestion?: string;
  documentContext?: ConversationDocumentContext | null;
  attachments?: ConversationAttachment[];
  /** Picks up the running answer `requestId` again. */
  reconnect?: boolean;
  /** The last event of it already applied; the API resumes after it. */
  lastEventId?: string;
};

/** A stream that just started; it keeps what an earlier one of it streamed. */
export function createStreamState(
  options: NewStreamOptions,
  previous: OpenAIConversationStreamState | undefined,
): OpenAIConversationStreamState {
  const messageId = options.replaceMessageId ?? options.requestId;
  const context = options.documentContext;
  const sameAnswer =
    options.reconnect &&
    previous !== undefined &&
    (previous.requestId === options.requestId ||
      previous.serverRequestId === options.requestId);

  // The API goes on after the last event this tab got: everything streamed
  // so far stays as it is.
  if (sameAnswer && options.lastEventId) {
    return {
      ...previous,
      conversationId: options.conversationId,
      requestId: options.requestId,
      isStreaming: true,
      isCancelling: false,
      completedAt: null,
      error: null,
      streamGone: false,
    };
  }

  // Otherwise the API sends the answer from its start: what an earlier
  // connection streamed of it goes, or it would be shown twice.
  let outputBlocksByMessageId = previous?.outputBlocksByMessageId ?? {};
  let traceEventsByMessageId = previous?.traceEventsByMessageId ?? {};
  if (sameAnswer) {
    const replayed = [messageId, previous.messageId];
    outputBlocksByMessageId = without(outputBlocksByMessageId, replayed);
    traceEventsByMessageId = without(traceEventsByMessageId, replayed);
  }

  return {
    conversationId: options.conversationId,
    organizationId: options.organizationId,
    workspaceId: options.workspaceId,
    requestId: options.requestId,
    serverRequestId: null,
    replaceMessageId: options.replaceMessageId,
    messageId: undefined,
    isStreaming: true,
    isCancelling: false,
    statusKey: null,
    statusMessage: null,
    statusTimings: null,
    message: options.initialQuestion
      ? {
          ...createEmptyMessage({
            id: messageId,
            question: options.initialQuestion,
            document_context:
              context?.scope === 'selected' || context?.scope === 'tagged'
                ? context
                : null,
            attachments: options.attachments ?? [],
          }),
          agent_name: null,
          renderKey: options.requestId,
        }
      : (previous?.message ?? null),
    outputBlocksByMessageId,
    traceEventsByMessageId,
    completedAt: null,
    preview: null,
    unread: false,
    error: null,
    streamGone: false,
    title: null,
    serverConversationId: null,
    followUpQuestions: [],
    clarificationQuestions: [],
  };
}

function without<T>(
  byMessageId: Record<string, T>,
  messageIds: (string | undefined)[],
): Record<string, T> {
  const rest = { ...byMessageId };
  for (const id of messageIds) if (id) delete rest[id];
  return rest;
}

/** The state of a stream that ended normally. */
export function finishedState(
  state: OpenAIConversationStreamState,
): OpenAIConversationStreamState {
  if (!state.isStreaming) return state;
  return {
    ...state,
    isStreaming: false,
    isCancelling: false,
    completedAt: Date.now(),
    preview: createPreview(state.message?.answer),
    unread: true,
    statusKey: null,
    statusMessage: null,
  };
}

// The API names each chunk `chatcmpl-<request id>`.
const CHUNK_ID_PREFIX = 'chatcmpl-';

/** The stream after one chunk of the answer. */
export function reduceChunk(
  current: OpenAIConversationStreamState,
  chunk: ChatCompletionChunk,
): OpenAIConversationStreamState {
  let state = current;

  if (!state.serverRequestId && chunk.id?.startsWith(CHUNK_ID_PREFIX)) {
    const serverRequestId = chunk.id.slice(CHUNK_ID_PREFIX.length);
    // A new answer is saved under the API's request id; an edited one keeps
    // the id of the question it replaces.
    const messageId = state.replaceMessageId ?? serverRequestId;
    state = withMessageId({ ...state, serverRequestId }, messageId);
  }
  if (chunk.conversation_id && !state.serverConversationId) {
    state = { ...state, serverConversationId: chunk.conversation_id };
  }

  const choice = chunk.choices[0];
  if (!choice) return state;
  const delta = choice.delta;

  if (delta.message_id) {
    state = withMessageId(state, delta.message_id);
  }
  const messageId =
    state.messageId ?? state.replaceMessageId ?? state.requestId;

  if (
    !state.message &&
    (delta.role ||
      delta.content ||
      delta.block_id ||
      delta.tool_calls?.length ||
      delta.trace_events?.length ||
      delta.brain_citations?.length ||
      delta.deltos_draft)
  ) {
    state = {
      ...state,
      message: {
        ...createEmptyMessage({ id: messageId, question: '' }),
        agent_name: null,
        renderKey: state.requestId,
      },
      outputBlocksByMessageId: {
        ...state.outputBlocksByMessageId,
        [messageId]: state.outputBlocksByMessageId[messageId] ?? [],
      },
      traceEventsByMessageId: {
        ...state.traceEventsByMessageId,
        [messageId]: state.traceEventsByMessageId[messageId] ?? [],
      },
    };
  }

  if (delta.follow_up_questions?.length) {
    state = { ...state, followUpQuestions: delta.follow_up_questions };
  }
  if (delta.clarification_form?.questions.length) {
    state = {
      ...state,
      clarificationQuestions: delta.clarification_form.questions,
    };
  }
  if (delta.commitment_card) {
    const card = delta.commitment_card;
    state = updateMessage(state, (message) => ({
      ...message,
      commitments: [
        ...(message.commitments ?? []).filter((item) => item.id !== card.id),
        card,
      ],
    }));
  }
  if (delta.deltos_draft) {
    const piece = delta.deltos_draft;
    state = updateMessage(state, (message) => ({
      ...message,
      deltos_drafts: withDraftPiece(message.deltos_drafts ?? [], piece),
    }));
  }
  if (delta.title) {
    state = { ...state, title: delta.title };
  }
  if (
    delta.sources ||
    delta.citations ||
    delta.brain_citations ||
    delta.tool_web_traces ||
    delta.generated_attachments ||
    delta.deltos ||
    delta.document_context ||
    delta.suggested_actions
  ) {
    state = updateMessage(state, (message) => ({
      ...message,
      sources: delta.sources ?? message.sources,
      citations: delta.citations ?? message.citations,
      brain_citations: delta.brain_citations ?? message.brain_citations,
      tool_web_traces: delta.tool_web_traces ?? message.tool_web_traces,
      generated_attachments:
        delta.generated_attachments ?? message.generated_attachments,
      deltos: delta.deltos ?? message.deltos,
      document_context: delta.document_context ?? message.document_context,
      suggested_actions: delta.suggested_actions ?? message.suggested_actions,
    }));
  }

  if (delta.discard_block_id) {
    state = discardBlock(state, messageId, delta.discard_block_id);
  }
  for (const event of delta.trace_events ?? []) {
    state = applyTraceEvent(state, messageId, event);
  }
  if (typeof delta.reasoning_content === 'string') {
    state = applyTraceEvent(state, messageId, {
      type: 'reasoning',
      content: delta.reasoning_content,
    });
  }
  for (const toolCall of delta.tool_calls ?? []) {
    state = applyToolCall(state, messageId, toolCall, delta.block_id);
  }

  if (typeof delta.content === 'string') {
    const content = delta.content;
    state = appendText(
      state,
      messageId,
      delta.block_id ?? `text-${messageId}`,
      content,
    );
    if (state.message) {
      state = {
        ...state,
        message: {
          ...state.message,
          answer: `${state.message.answer ?? ''}${content}`,
        },
        statusKey: null,
        statusMessage: null,
      };
    }
  }

  return choice.finish_reason ? finishedState(state) : state;
}

/** Keys the streamed message by its saved id from now on. */
function withMessageId(
  state: OpenAIConversationStreamState,
  messageId: string,
): OpenAIConversationStreamState {
  return {
    ...state,
    messageId,
    message: state.message ? { ...state.message, id: messageId } : null,
  };
}

function updateMessage(
  state: OpenAIConversationStreamState,
  update: (message: ConversationStreamMessage) => ConversationStreamMessage,
): OpenAIConversationStreamState {
  return state.message ? { ...state, message: update(state.message) } : state;
}

function setBlocks(
  state: OpenAIConversationStreamState,
  messageId: string,
  blocks: ConversationOutputBlock[],
): OpenAIConversationStreamState {
  return {
    ...state,
    outputBlocksByMessageId: {
      ...state.outputBlocksByMessageId,
      [messageId]: blocks,
    },
  };
}

function setTrace(
  state: OpenAIConversationStreamState,
  messageId: string,
  events: StreamTraceEvent[],
): OpenAIConversationStreamState {
  return {
    ...state,
    traceEventsByMessageId: {
      ...state.traceEventsByMessageId,
      [messageId]: events,
    },
  };
}

function appendText(
  state: OpenAIConversationStreamState,
  messageId: string,
  blockId: string,
  content: string,
): OpenAIConversationStreamState {
  const blocks = state.outputBlocksByMessageId[messageId] ?? [];
  const last = blocks[blocks.length - 1];
  return setBlocks(
    state,
    messageId,
    last?.type === 'text' && last.id === blockId
      ? [...blocks.slice(0, -1), { ...last, text: last.text + content }]
      : [...blocks, { type: 'text', id: blockId, text: content }],
  );
}

/**
 * Forgets a block's streamed text and reasoning: its model call is being
 * repeated, and the repeat streams the block again from the start.
 */
function discardBlock(
  state: OpenAIConversationStreamState,
  messageId: string,
  blockId: string,
): OpenAIConversationStreamState {
  const blocks = state.outputBlocksByMessageId[messageId] ?? [];
  const discardedText = blocks
    .map((block) =>
      block.type === 'text' && block.id === blockId ? block.text : '',
    )
    .join('');
  state = setBlocks(
    state,
    messageId,
    blocks.filter((block) => !(block.type === 'text' && block.id === blockId)),
  );
  state = setTrace(
    state,
    messageId,
    (state.traceEventsByMessageId[messageId] ?? []).filter(
      (event) => !(event.type === 'reasoning' && event.block_id === blockId),
    ),
  );
  return updateMessage(state, (message) => {
    const answer = message.answer ?? '';
    // The block streams last, so its text is the end of the answer.
    return discardedText && answer.endsWith(discardedText)
      ? { ...message, answer: answer.slice(0, -discardedText.length) }
      : message;
  });
}

function applyTraceEvent(
  state: OpenAIConversationStreamState,
  messageId: string,
  event: StreamTraceEvent,
): OpenAIConversationStreamState {
  if (!event.type) return state;
  const events = state.traceEventsByMessageId[messageId] ?? [];

  if (event.type === 'tool_start' || event.type === 'tool_end') {
    state = updateToolBlock(state, messageId, event);
  }
  if (event.type === 'status') {
    const timings = event.timings ?? null;
    return setTrace(
      {
        ...state,
        statusKey: STREAM_STATUS_KEYS[event.status] ?? null,
        statusMessage: event.message ?? null,
        statusTimings: timings,
      },
      messageId,
      [
        ...events,
        {
          type: 'status',
          status: event.status,
          message: event.message,
          details: event.details,
          timings,
        },
      ],
    );
  }
  return setTrace(state, messageId, [...events, event]);
}

/** A worker's tool event moves the matching tool card along. */
function updateToolBlock(
  state: OpenAIConversationStreamState,
  messageId: string,
  event: Extract<StreamTraceEvent, { type: 'tool_start' | 'tool_end' }>,
): OpenAIConversationStreamState {
  const toolCallId = event.tool_call_id ?? '';
  const name = event.tool ?? 'tool';
  const blocks = state.outputBlocksByMessageId[messageId] ?? [];
  const index = blocks.findIndex(
    (block) =>
      block.type === 'tool_call' &&
      ((toolCallId && block.id === toolCallId) || block.name === name),
  );
  const block = blocks[index];
  if (!block || block.type !== 'tool_call') return state;
  const updated: ConversationOutputBlock = {
    ...block,
    status:
      event.type === 'tool_end'
        ? event.status === 'error'
          ? 'failed'
          : 'completed'
        : 'running',
    summary: event.summary ?? block.summary,
    result:
      (event.type === 'tool_end' ? event.result : undefined) ?? block.result,
  };
  return setBlocks(state, messageId, [
    ...blocks.slice(0, index),
    updated,
    ...blocks.slice(index + 1),
  ]);
}

type ToolCallTraceEvent = Extract<StreamTraceEvent, { type: 'tool_start' }>;

function isSameToolCall(
  event: StreamTraceEvent,
  toolCall: { index: number; id?: string },
): event is ToolCallTraceEvent {
  if (event.type !== 'tool_start' || event.source !== 'tool_call') return false;
  if (toolCall.id && event.tool_call_id === toolCall.id) return true;
  return event.tool_call_index === toolCall.index;
}

/** A tool call the model streams: its card, and its step in the trace. */
function applyToolCall(
  state: OpenAIConversationStreamState,
  messageId: string,
  toolCall: ChatCompletionChunkToolCall,
  blockId?: string | null,
): OpenAIConversationStreamState {
  const name = toolCall.function?.name;
  const args = toolCall.function?.arguments;
  const events = state.traceEventsByMessageId[messageId] ?? [];
  const known = events.find((event) => isSameToolCall(event, toolCall)) as
    | ToolCallTraceEvent
    | undefined;
  const resolvedName = name ?? known?.tool;

  if (resolvedName) {
    const toolCallId = toolCall.id ?? known?.tool_call_id;
    const outputBlockId =
      toolCallId ?? `tool-${blockId ?? messageId}-${toolCall.index}`;
    const blocks = state.outputBlocksByMessageId[messageId] ?? [];
    const blockIndex = blocks.findIndex(
      (block) => block.type === 'tool_call' && block.id === outputBlockId,
    );
    const toolBlock: ConversationOutputBlock = {
      type: 'tool_call',
      id: outputBlockId,
      name: resolvedName,
      status: 'running',
      args: parseToolCallArguments(args),
      toolCallIndex: toolCall.index,
    };
    state = setBlocks(
      state,
      messageId,
      blockIndex >= 0
        ? [
            ...blocks.slice(0, blockIndex),
            { ...blocks[blockIndex], ...toolBlock },
            ...blocks.slice(blockIndex + 1),
          ]
        : [...blocks, toolBlock],
    );

    const traceEvent: ToolCallTraceEvent = {
      type: 'tool_start',
      source: 'tool_call',
      // The model turn, not the tool call: the thinking panel groups trace
      // events by turn and places each group after that turn's output.
      block_id: blockId ?? outputBlockId,
      tool: resolvedName,
      tool_call_id: toolCallId,
      tool_call_index: toolCall.index,
      short_description: formatToolCallDescription(resolvedName, args),
      details: parseToolCallArguments(args),
    };
    const existingIndex = events.findIndex((event) =>
      isSameToolCall(event, toolCall),
    );
    state = setTrace(
      state,
      messageId,
      existingIndex === -1
        ? [...events, traceEvent]
        : events.map((event, index) =>
            index === existingIndex
              ? ({ ...event, ...traceEvent } as StreamTraceEvent)
              : event,
          ),
    );
  }

  // The answer was routed to an agent; its badge shows while it streams.
  if (name === 'agent_selected' && args) {
    const selected = parseToolCallArguments(args) as {
      agent_id?: string | null;
      agent_name?: string | null;
    } | null;
    if (selected && typeof selected === 'object') {
      state = updateMessage(state, (message) => ({
        ...message,
        agent_id: selected.agent_id ?? message.agent_id,
        agent_name: selected.agent_name ?? message.agent_name,
      }));
    }
  }
  return state;
}

function parseToolCallArguments(args: string | undefined): unknown {
  if (!args) return undefined;
  try {
    return JSON.parse(args) as unknown;
  } catch {
    return args;
  }
}

function formatToolCallDescription(name: string, args: string | undefined) {
  const parsed = parseToolCallArguments(args);
  if (
    name === 'search_knowledge_base' &&
    parsed !== null &&
    typeof parsed === 'object' &&
    'queries' in parsed &&
    Array.isArray(parsed.queries)
  ) {
    return parsed.queries.join(', ');
  }
  return name;
}

function createPreview(answer: string | null | undefined) {
  const preview = (answer ?? '').replace(/\s+/g, ' ').trim();
  return preview ? preview.slice(0, 180) : null;
}

/**
 * The drafts after one streamed piece: its text is added to the draft of its
 * call. A finished call keeps its draft only if it made a version (the panel
 * moves to it); a failed one drops it.
 */
export function withDraftPiece(
  drafts: readonly DeltosDraft[],
  piece: DeltosDraftDelta,
): DeltosDraft[] {
  const found = drafts.find((item) => item.tool_call_id === piece.tool_call_id);
  if (piece.done && !piece.deltos_id) {
    return drafts.filter((item) => item !== found);
  }
  const draft: DeltosDraft = {
    tool_call_id: piece.tool_call_id,
    mode: piece.mode ?? found?.mode ?? 'create',
    title: piece.title ?? found?.title,
    deltos_id: piece.deltos_id ?? found?.deltos_id,
    body: (found?.body ?? '') + (piece.body_delta ?? ''),
    done: piece.done ?? found?.done,
    version: piece.version ?? found?.version,
  };
  return found
    ? drafts.map((item) => (item === found ? draft : item))
    : [...drafts, draft];
}
