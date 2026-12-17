import type {
  ConversationStreamMessage,
  OpenAIConversationStreamState,
} from '../streams/stream-state';

/**
 * The conversation with the stream's answer in it: in place of the question
 * it answers (an edited one, or the same answer saved meanwhile), else after
 * the rest.
 *
 * Ordered output blocks stay live-stream state only; saved messages keep
 * using their answer text.
 */
export function mergeStreamMessage(
  messages: ConversationStreamMessage[],
  stream: Pick<
    OpenAIConversationStreamState,
    'message' | 'replaceMessageId' | 'completedAt' | 'streamGone'
  > | null,
): ConversationStreamMessage[] {
  const streamMessage = stream?.message;
  if (!streamMessage) return messages;

  const index = messages.findIndex(
    (message) =>
      message.id === streamMessage.id || message.id === stream.replaceMessageId,
  );
  if (index === -1) return [...messages, streamMessage];

  const saved = messages[index];
  // The answer ended while the page was away (e.g. a locked phone): what the
  // stream got before the connection died is only a fragment of the saved one.
  if (stream.streamGone && saved.answer?.trim()) return messages;
  const merged =
    stream.completedAt && saved.answer?.trim()
      ? {
          ...streamMessage,
          id: saved.id,
          timestamp: saved.timestamp,
          sources: saved.sources,
          citations: saved.citations,
          brain_citations:
            saved.brain_citations ?? streamMessage.brain_citations,
          rating: saved.rating,
          feedback_text: saved.feedback_text,
          tool_web_traces: saved.tool_web_traces,
          // The stream receives generated attachments in the terminal
          // metadata delta. Prefer them over a stale saved snapshot, which is
          // why a newly created file must not require a page refresh.
          generated_attachments: streamMessage.generated_attachments?.length
            ? streamMessage.generated_attachments
            : saved.generated_attachments,
          // Like generated attachments: the cards arrive with the final delta.
          deltos: streamMessage.deltos?.length
            ? streamMessage.deltos
            : saved.deltos,
          // The web-access recommendation arrives after finish_reason, so the
          // saved snapshot usually has no actions yet. Keeping the streamed
          // ones is why the suggestion needs no page refresh.
          suggested_actions: saved.suggested_actions?.length
            ? saved.suggested_actions
            : streamMessage.suggested_actions,
          // The saved answer carries the tasks' current status; until it is
          // loaded, the cards streamed with the answer stand in.
          commitments: saved.commitments?.length
            ? saved.commitments
            : streamMessage.commitments,
        }
      : streamMessage;
  return messages.map((message, position) =>
    position === index ? merged : message,
  );
}
