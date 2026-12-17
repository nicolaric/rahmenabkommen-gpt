import { rateMessage } from '@yeos/data-access/api';
import { trackAppEvent } from '@yeos/utils';
import { useState } from 'react';

type Scope = { organizationId?: string; workspaceId?: string };
type RatedMessage = {
  id: string;
  rating?: number | null;
  feedback_text?: string | null;
};

/**
 * Thumbs up and down on answers, with the words a thumbs down asks for. The
 * rating shows right away; the saved message catches up on the next load.
 */
export function useMessageFeedback({ organizationId, workspaceId }: Scope) {
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [feedbackTexts, setFeedbackTexts] = useState<
    Record<string, string | null>
  >({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editorMessageId, setEditorMessageId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<Record<string, boolean>>({});

  const rate = async (
    messageId: string,
    rating: 1 | -1,
    feedbackText?: string,
  ): Promise<boolean> => {
    const text = feedbackText?.trim() || null;
    setSubmitting((current) => ({ ...current, [messageId]: true }));
    try {
      await rateMessage(
        messageId,
        { rating, feedback_text: text },
        organizationId,
        { workspaceId },
      );
    } catch (error) {
      console.error('Failed to rate message:', error);
      return false;
    } finally {
      setSubmitting((current) => ({ ...current, [messageId]: false }));
    }
    trackAppEvent('answer_rated', { rating: rating > 0 ? 'up' : 'down' });
    setRatings((current) => ({ ...current, [messageId]: rating }));
    setFeedbackTexts((current) => ({
      ...current,
      [messageId]: rating < 0 ? text : null,
    }));
    if (rating > 0) {
      setEditorMessageId((current) => (current === messageId ? null : current));
      setDrafts((current) => ({ ...current, [messageId]: '' }));
    }
    return true;
  };

  return {
    ratingOf: (message: RatedMessage) => ratings[message.id] ?? message.rating,
    feedbackTextOf: (message: RatedMessage) =>
      feedbackTexts[message.id] ?? message.feedback_text ?? '',
    draftOf: (message: RatedMessage) => drafts[message.id] ?? '',
    setDraft: (messageId: string, text: string) =>
      setDrafts((current) => ({ ...current, [messageId]: text })),
    isEditorOpen: (message: RatedMessage) => editorMessageId === message.id,
    isSubmitting: (message: RatedMessage) => submitting[message.id] ?? false,
    rateUp: (message: RatedMessage) => void rate(message.id, 1),
    /** Opens the feedback editor, with what was said before. */
    rateDown: (message: RatedMessage) => {
      const existing = feedbackTexts[message.id] ?? message.feedback_text ?? '';
      setDrafts((current) => ({
        ...current,
        [message.id]: current[message.id] ?? existing,
      }));
      setEditorMessageId(message.id);
    },
    closeEditor: () => setEditorMessageId(null),
    submitFeedback: async (message: RatedMessage) => {
      const saved = await rate(message.id, -1, drafts[message.id] ?? '');
      if (saved) {
        setEditorMessageId((current) =>
          current === message.id ? null : current,
        );
      }
    },
  };
}
