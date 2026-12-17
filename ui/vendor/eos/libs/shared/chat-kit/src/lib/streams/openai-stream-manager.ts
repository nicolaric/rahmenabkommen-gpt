import {
  cancelConversationRequest,
  getApiErrorStatus,
  streamChatCompletion,
  type ConversationAttachment,
  type ConversationDocumentContext,
} from '@yeos/data-access/api';
import { monotonicNow } from '../utils/monotonic-now';
import {
  createStreamState,
  finishedState,
  reduceChunk,
  type OpenAIConversationStreamState,
} from './stream-state';

export * from './stream-state';

export type OpenAIConversationStreamActivity = Pick<
  OpenAIConversationStreamState,
  | 'conversationId'
  | 'organizationId'
  | 'workspaceId'
  | 'completedAt'
  | 'preview'
  | 'unread'
  | 'title'
>;

export type StartStreamOptions = {
  /** Unset for a new conversation; the API names it in the first chunk. */
  conversationId?: string;
  /**
   * The organization the API answers in. Apps whose proxy pins it (chat-ui)
   * leave it out.
   */
  organizationId?: string;
  workspaceId?: string;
  requestId: string;
  /** The question being edited, answered again in its place. */
  replaceMessageId?: string;
  initialQuestion?: string;
  /** Resume the running answer `requestId` instead of asking anew. */
  reconnect?: boolean;
  /**
   * With `reconnect`: the last event this tab applied. The API resumes after
   * it, and what was streamed so far is kept; without it the answer is
   * streamed again from its start.
   */
  lastEventId?: string;
  documentContext?: ConversationDocumentContext | null;
  requireDocumentSources?: boolean;
  /** Draft attachments sent with the question; shown on it right away. */
  attachments?: ConversationAttachment[];
};

type Listener = () => void;

/** An event the API sent all of, and the answer once it was applied. */
type ResumePoint = { eventId: string; state: OpenAIConversationStreamState };

// The OpenAI-compatible API requires a model; it answers with its own.
const MODEL = 'yeos';
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY_MS = 1_000;
// The API sends a keepalive every 15 seconds. A locked phone or a sleeping
// laptop drops the connection without telling the page: the read neither
// ends nor fails, so silence is the only sign. Past these, the stream is
// taken as dead and resumed (or, if it ended meanwhile, reloaded).
const STALL_AFTER_MS = 45_000;
const STALL_WHEN_VISIBLE_AFTER_MS = 20_000;
const STALL_CHECK_INTERVAL_MS = 5_000;

export type StreamManagerOptions = {
  /** Silence after which a running answer is resumed. */
  stallAfterMs?: number;
  /** The same, checked when the page becomes visible again. */
  stallWhenVisibleAfterMs?: number;
};

/** Raised into a stream that went silent, so it is resumed, not stopped. */
class StreamStalled extends Error {
  constructor() {
    super('The answer stopped arriving');
    this.name = 'StreamStalled';
  }
}
const RENDER_YIELD_INTERVAL_MS = 8;

/** The key a stream of a new conversation has until the API names it. */
const newConversationKey = (requestId: string) => `new-${requestId}`;

/**
 * The running answers of every conversation, kept outside React so they go on
 * while the user is on another page. One stream per conversation; a
 * follow-up question replaces the previous one.
 */
export class OpenAIConversationStreamManager {
  private streams = new Map<string, OpenAIConversationStreamState>();
  private snapshot = new Map<string, OpenAIConversationStreamState>();
  private activitySnapshot = new Map<
    string,
    OpenAIConversationStreamActivity
  >();
  private abortControllers = new Map<string, AbortController>();
  private reconnectAttempts = new Map<string, number>();
  private listeners = new Set<Listener>();
  private activityListeners = new Set<Listener>();
  private viewers = new Map<string, number>();
  private readonly stallAfterMs: number;
  private readonly stallWhenVisibleAfterMs: number;

  constructor(options: StreamManagerOptions = {}) {
    this.stallAfterMs = options.stallAfterMs ?? STALL_AFTER_MS;
    this.stallWhenVisibleAfterMs = Math.min(
      options.stallWhenVisibleAfterMs ?? STALL_WHEN_VISIBLE_AFTER_MS,
      this.stallAfterMs,
    );
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot() {
    return this.snapshot;
  }

  subscribeActivity(listener: Listener) {
    this.activityListeners.add(listener);
    return () => this.activityListeners.delete(listener);
  }

  getActivitySnapshot() {
    return this.activitySnapshot;
  }

  /**
   * Streams the answer to a question (or resumes a running one). Resolves
   * with the conversation id once the API names it, or when the stream ends
   * without one; rejects when the API refuses the request.
   */
  start(options: StartStreamOptions): Promise<string | undefined> {
    const streamKey =
      options.conversationId ?? newConversationKey(options.requestId);
    const existing = this.streams.get(streamKey);
    // Resuming by the API's request id finds the stream this tab started.
    // Only a request still running in this tab: a stream that failed and
    // waits to be resumed keeps `isStreaming`, and must be restarted.
    if (
      existing?.isStreaming &&
      this.abortControllers.has(streamKey) &&
      (existing.requestId === options.requestId ||
        existing.serverRequestId === options.requestId)
    ) {
      return Promise.resolve(existing.serverConversationId ?? undefined);
    }

    // Resuming after an event needs what came before it; without it, the
    // answer is streamed again from its start.
    if (
      options.lastEventId &&
      existing?.requestId !== options.requestId &&
      existing?.serverRequestId !== options.requestId
    ) {
      options = { ...options, lastEventId: undefined };
    }

    this.abortControllers.get(streamKey)?.abort();
    for (const [key, state] of this.streams) {
      if (state.requestId === options.requestId && key !== streamKey) {
        this.abortControllers.get(key)?.abort();
        this.streams.delete(key);
      }
    }

    this.streams.set(
      streamKey,
      createStreamState({ ...options, conversationId: streamKey }, existing),
    );
    this.emit(true);

    const abortController = new AbortController();
    this.abortControllers.set(streamKey, abortController);
    return this.run(options, streamKey, abortController);
  }

  private async run(
    options: StartStreamOptions,
    streamKey: string,
    abortController: AbortController,
  ): Promise<string | undefined> {
    let key = streamKey;
    const naming: { resolve?: (conversationId: string) => void } = {};
    const named = new Promise<string>((resolve) => {
      naming.resolve = resolve;
    });
    let lastActivityAt = monotonicNow();
    let stalled = false;
    // Where a reconnect of this answer picks up: the last event whose chunks
    // were all applied, and the answer as it was then. A chunk of the next
    // event may be in already, and that event comes again whole.
    const resumeAfter = options.reconnect ? options.lastEventId : undefined;
    const resumedFrom = this.streams.get(streamKey);
    let resumePoint: ResumePoint | undefined =
      resumeAfter && resumedFrom
        ? { eventId: resumeAfter, state: resumedFrom }
        : undefined;
    const stopIfSilent = (silentForMs: number) => {
      if (abortController.signal.aborted) return;
      if (monotonicNow() - lastActivityAt < silentForMs) return;
      stalled = true;
      abortController.abort(new StreamStalled());
    };
    const watchdog = setInterval(
      () => stopIfSilent(this.stallAfterMs),
      Math.min(STALL_CHECK_INTERVAL_MS, this.stallAfterMs),
    );
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      stopIfSilent(this.stallWhenVisibleAfterMs);
    };
    const hasDocument = typeof document !== 'undefined';
    if (hasDocument) {
      document.addEventListener('visibilitychange', onVisible);
      // Coming back from the back-forward cache or the network.
      window.addEventListener('pageshow', onVisible);
      window.addEventListener('online', onVisible);
    }
    const finished = (async () => {
      try {
        const stream = streamChatCompletion(
          {
            model: MODEL,
            messages:
              options.initialQuestion && !options.reconnect
                ? [{ role: 'user', content: options.initialQuestion }]
                : [],
            stream: true,
            conversation_id: options.conversationId,
            request_id: options.reconnect ? options.requestId : undefined,
            replace_message_id: options.reconnect
              ? undefined
              : options.replaceMessageId,
            workspaceId: options.workspaceId,
            document_context: options.documentContext,
            require_document_sources: options.requireDocumentSources,
            // A reconnect resumes the running answer; the attachments were
            // already sent with the original request.
            attachment_ids:
              !options.reconnect && options.attachments?.length
                ? options.attachments.map((attachment) => attachment.id)
                : undefined,
          },
          options.organizationId,
          {
            workspaceId: options.workspaceId,
            signal: abortController.signal,
            onActivity: () => {
              lastActivityAt = monotonicNow();
            },
            lastEventId: resumeAfter,
            // Comes after the event's chunks, which are applied by then.
            onEventId: (eventId) => {
              const state = this.streams.get(key);
              if (state?.requestId === options.requestId) {
                resumePoint = { eventId, state };
              }
            },
          },
        );

        let lastRenderYieldAt = monotonicNow();
        for await (const chunk of stream) {
          if (abortController.signal.aborted) break;
          this.reconnectAttempts.delete(key);

          if (chunk.conversation_id && key !== chunk.conversation_id) {
            if (key === newConversationKey(options.requestId)) {
              key = this.rekey(key, chunk.conversation_id, abortController);
            }
          }
          if (chunk.conversation_id) naming.resolve?.(chunk.conversation_id);

          this.updateRequest(key, options.requestId, (state) =>
            reduceChunk(state, chunk),
          );

          // An SSE reader can yield a burst of events through microtasks.
          // Yield periodically so React and the browser can paint the
          // updated response rather than appearing frozen until the stream
          // finishes.
          if (monotonicNow() - lastRenderYieldAt >= RENDER_YIELD_INTERVAL_MS) {
            await yieldToBrowser();
            lastRenderYieldAt = monotonicNow();
          }
        }

        if (stalled) throw new StreamStalled();
        // Some SSE proxies close the stream without forwarding the final
        // finish_reason chunk. Always finalize a normally closed stream so
        // the response controls are not left in a loading state.
        this.updateRequest(key, options.requestId, (state) =>
          abortController.signal.aborted
            ? stopped(state)
            : finishedState(state),
        );
        return this.streams.get(key)?.serverConversationId ?? undefined;
      } catch (error) {
        return this.fail(
          options,
          key,
          stalled ? new StreamStalled() : error,
          abortController,
          stalled,
          resumePoint,
        );
      } finally {
        clearInterval(watchdog);
        if (hasDocument) {
          document.removeEventListener('visibilitychange', onVisible);
          window.removeEventListener('pageshow', onVisible);
          window.removeEventListener('online', onVisible);
        }
        if (this.abortControllers.get(key) === abortController) {
          this.abortControllers.delete(key);
        }
      }
    })();
    return Promise.race([named, finished]);
  }

  private fail(
    options: StartStreamOptions,
    key: string,
    error: unknown,
    abortController: AbortController,
    stalled = false,
    resumePoint?: ResumePoint,
  ): string | undefined {
    const conversationId = this.streams.get(key)?.serverConversationId;
    // A silent stream was aborted by the watchdog: resume it like a dropped
    // connection rather than stopping the answer.
    if (abortController.signal.aborted && !stalled) {
      this.updateRequest(key, options.requestId, stopped);
      return conversationId ?? undefined;
    }
    console.error('OpenAI stream error:', error);

    const status = getApiErrorStatus(error);
    if (options.reconnect && status === 404) {
      // The run ended while we were away (finished, failed or expired):
      // not an error to show, the saved conversation tells the rest.
      this.reconnectAttempts.delete(key);
      this.updateRequest(key, options.requestId, (state) => ({
        ...stopped(state),
        error: null,
        streamGone: true,
      }));
      return conversationId ?? undefined;
    }
    // A rejected request (plan limit, permissions, bad payload) will be
    // rejected again on every retry, so surface it to the caller instead of
    // burning the reconnect budget.
    if (typeof status === 'number' && status >= 400 && status < 500) {
      this.reconnectAttempts.delete(key);
      const message = error instanceof Error ? error.message : '';
      this.updateRequest(key, options.requestId, (state) => ({
        ...stopped(state),
        error: { kind: 'rejected', status, message },
      }));
      throw error;
    }

    const attempts = this.reconnectAttempts.get(key) ?? 0;
    const serverRequestId = this.streams.get(key)?.serverRequestId;
    // A request the API never acknowledged cannot be resumed.
    if (
      attempts < MAX_RECONNECT_ATTEMPTS &&
      (serverRequestId || options.reconnect)
    ) {
      this.reconnectAttempts.set(key, attempts + 1);
      this.updateRequest(key, options.requestId, (state) => ({
        ...(resumePoint?.state ?? state),
        error: { kind: 'reconnecting' },
      }));
      setTimeout(
        () => {
          void this.start({
            ...options,
            conversationId: conversationId ?? options.conversationId,
            requestId: serverRequestId ?? options.requestId,
            reconnect: true,
            lastEventId: resumePoint?.eventId,
          }).catch(() => undefined);
        },
        RECONNECT_DELAY_MS * (attempts + 1),
      );
      return conversationId ?? undefined;
    }

    this.reconnectAttempts.delete(key);
    this.updateRequest(key, options.requestId, (state) => ({
      ...stopped(state),
      error: {
        kind: 'connectionLost',
        message: error instanceof Error && error.message ? error.message : null,
      },
    }));
    return undefined;
  }

  /** Moves a new conversation's stream to the id the API gave it. */
  private rekey(
    from: string,
    conversationId: string,
    abortController: AbortController,
  ) {
    const state = this.streams.get(from);
    if (!state) return from;
    this.streams.delete(from);
    this.streams.set(conversationId, {
      ...state,
      conversationId,
      serverConversationId: conversationId,
    });
    this.abortControllers.delete(from);
    this.abortControllers.set(conversationId, abortController);
    this.emit(true);
    return conversationId;
  }

  private setCancelling(conversationId: string, isCancelling: boolean) {
    this.update(conversationId, (current) =>
      current.isCancelling === isCancelling
        ? current
        : { ...current, isCancelling },
    );
  }

  /**
   * Stops the conversation's running answer: the API ends it, then the
   * stream is closed. Rejects (and the answer goes on) when the API refuses.
   */
  async cancel(conversationId: string) {
    const state = this.streams.get(conversationId);
    if (!state?.isStreaming || state.isCancelling) return;
    this.setCancelling(conversationId, true);
    try {
      await cancelConversationRequest(
        state.serverRequestId ?? state.requestId,
        state.organizationId ?? '',
        { workspaceId: state.workspaceId },
      );
    } catch (error) {
      this.setCancelling(conversationId, false);
      throw error;
    }
    this.abortControllers.get(conversationId)?.abort();
    this.reconnectAttempts.delete(conversationId);
  }

  /**
   * Marks a conversation as shown on screen until the returned release is
   * called. A page that shows a stream before the URL names its conversation
   * (a new conversation, while it navigates) uses this so the shell does not
   * announce the answer the user is already reading.
   */
  view(conversationId: string): () => void {
    this.viewers.set(
      conversationId,
      (this.viewers.get(conversationId) ?? 0) + 1,
    );
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = (this.viewers.get(conversationId) ?? 1) - 1;
      if (count > 0) this.viewers.set(conversationId, count);
      else this.viewers.delete(conversationId);
    };
  }

  isViewed(conversationId: string): boolean {
    return this.viewers.has(conversationId);
  }

  markRead(conversationId: string) {
    this.update(conversationId, (current) =>
      current.unread ? { ...current, unread: false } : current,
    );
  }

  /** Updates the stream only while it still belongs to this request. */
  private updateRequest(
    conversationId: string,
    requestId: string,
    updater: (
      state: OpenAIConversationStreamState,
    ) => OpenAIConversationStreamState,
  ) {
    this.update(conversationId, (state) =>
      state.requestId === requestId ? updater(state) : state,
    );
  }

  private update(
    conversationId: string,
    updater: (
      state: OpenAIConversationStreamState,
    ) => OpenAIConversationStreamState,
  ) {
    const current = this.streams.get(conversationId);
    if (!current) return;
    const next = updater(current);
    if (next === current) return;
    this.streams.set(conversationId, next);
    this.emit(hasActivityChanged(current, next));
  }

  private emit(activityChanged: boolean) {
    this.snapshot = new Map(this.streams);
    for (const listener of this.listeners) listener();
    if (!activityChanged) return;

    this.activitySnapshot = new Map(
      [...this.streams.entries()].map(([key, state]) => [
        key,
        toActivity(state),
      ]),
    );
    for (const listener of this.activityListeners) listener();
  }
}

/** A stream that ended without finishing its answer. */
function stopped(
  state: OpenAIConversationStreamState,
): OpenAIConversationStreamState {
  return state.isStreaming || state.isCancelling
    ? { ...state, isStreaming: false, isCancelling: false }
    : state;
}

function yieldToBrowser() {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

function toActivity(
  state: OpenAIConversationStreamState,
): OpenAIConversationStreamActivity {
  return {
    conversationId: state.conversationId,
    organizationId: state.organizationId,
    workspaceId: state.workspaceId,
    completedAt: state.completedAt,
    preview: state.preview,
    unread: state.unread,
    title: state.title,
  };
}

function hasActivityChanged(
  current: OpenAIConversationStreamState,
  next: OpenAIConversationStreamState,
) {
  const before = toActivity(current);
  const after = toActivity(next);
  return (Object.keys(before) as Array<keyof typeof before>).some(
    (field) => before[field] !== after[field],
  );
}

export const openaiConversationStreamManager =
  new OpenAIConversationStreamManager();
