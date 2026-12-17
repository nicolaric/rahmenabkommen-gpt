import {
  apiFetch,
  withScope,
  type ApiContextOptions,
} from '@yeos/data-access/shared';
import type {
  ChatCompletionChunk,
  ChatCompletionRequest,
} from './openai.schemas';

const apiUrl = import.meta.env.VITE_API_URL;
const baseUrl = `${apiUrl}/chat/completions`;

/**
 * The browser's IANA time zone, so the assistant knows the user's local date
 * and time ("tomorrow at 9"). Left out when the browser does not report one.
 */
function timezoneHeader(): Record<string, string> {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timeZone ? { 'X-Yeos-Timezone': timeZone } : {};
  } catch {
    return {};
  }
}

/**
 * The API ended the stream before the answer was done (its pod is shutting
 * down, or the worker went silent). The answer may still be running, so
 * callers resume it with the request id like a dropped connection.
 */
export class StreamInterruptedError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = 'StreamInterruptedError';
  }
}

type StreamErrorPayload = { error: { message?: string; code?: string } };

function isStreamError(payload: unknown): payload is StreamErrorPayload {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'error' in payload &&
    !('choices' in payload)
  );
}

/**
 * Streams the chat completion. A rejected request throws `ApiError`: the
 * status has to travel with the error, because callers distinguish a plan
 * limit (402) from a transient failure, and a bare Error would make every
 * rejection look the same.
 */
export async function* streamChatCompletion(
  request: ChatCompletionRequest,
  // Left out where the app's proxy pins the organization.
  organizationId: string | undefined,
  options?: ApiContextOptions & {
    signal?: AbortSignal;
    /** Called for every piece that arrives, keepalive comments included. */
    onActivity?: () => void;
    /**
     * Resumes a reconnected stream after this event (as `Last-Event-ID`);
     * without it the API sends the answer from its start.
     */
    lastEventId?: string;
    /** Called with each event's id once all of its chunks were yielded. */
    onEventId?: (id: string) => void;
  },
): AsyncGenerator<ChatCompletionChunk, void, unknown> {
  const response = await apiFetch(
    withScope(baseUrl, organizationId, options),
    {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        ...timezoneHeader(),
        ...(options?.lastEventId
          ? { 'Last-Event-ID': options.lastEventId }
          : {}),
      },
      signal: options?.signal,
    },
    { body: request },
  );

  const body = response.body;
  if (!body) {
    throw new Error('Response body is empty');
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      options?.onActivity?.();

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) continue;
        if (trimmed.startsWith('id:')) {
          const id = trimmed.slice('id:'.length).trim();
          if (id) options?.onEventId?.(id);
          continue;
        }
        if (!trimmed.startsWith('data: ')) continue;

        const payload = trimmed.slice('data: '.length).trim();
        if (payload === '[DONE]') {
          return;
        }

        // Not validated: chunks arrive many times a second, and the API
        // passes the worker's trace events through as they are.
        let chunk: ChatCompletionChunk | StreamErrorPayload;
        try {
          chunk = JSON.parse(payload) as ChatCompletionChunk;
        } catch (error) {
          console.error('Failed to parse SSE chunk:', payload, error);
          continue;
        }
        if (isStreamError(chunk)) {
          throw new StreamInterruptedError(
            chunk.error.message || 'The answer stream was interrupted.',
            chunk.error.code,
          );
        }

        yield chunk;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
