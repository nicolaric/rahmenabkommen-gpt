import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  isDictationSupported,
  useDictation,
  type DictationError,
  type DictationTranscriber,
} from './use-dictation';

/* A question ends after this much silence; shorter pauses are breathing or
   thinking within it. */
const END_OF_QUESTION_SILENCE_MS = 2000;
/* Listening stops if nothing is said after the tap. */
const NOTHING_SAID_MS = 8000;

const noTranscriber: DictationTranscriber = () => Promise.resolve('');

/**
 * The composer's microphone. The dictated text joins what is in the input, or
 * goes to `onDictation` as a question of its own, which then also ends by
 * itself when the user stops talking.
 */
export function useComposerDictation({
  message,
  setMessage,
  textareaRef,
  onTranscribe,
  onDictation,
}: {
  message: string;
  setMessage: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onTranscribe?: DictationTranscriber;
  onDictation?: (text: string, final: boolean) => void;
}) {
  const { t } = useTranslation('chatKit');
  // Checked after mount: the server render cannot know the browser.
  const [canDictate, setCanDictate] = useState(false);
  useEffect(() => {
    setCanDictate(Boolean(onTranscribe) && isDictationSupported());
  }, [onTranscribe]);

  // What was in the input when dictation started; the dictated text follows.
  const baseRef = useRef('');
  const dictation = useDictation({
    transcribe: onTranscribe ?? noTranscriber,
    endAfterSilenceMs: onDictation ? END_OF_QUESTION_SILENCE_MS : undefined,
    giveUpAfterMs: onDictation ? NOTHING_SAID_MS : undefined,
    onText: (text, final) => {
      if (onDictation) {
        onDictation(text, final);
        return;
      }
      const base = baseRef.current;
      setMessage(base && text ? `${base} ${text}` : base || text);
      if (!final) return;
      requestAnimationFrame(() => {
        const textarea = textareaRef.current;
        if (!textarea) return;
        textarea.focus();
        const end = textarea.value.length;
        textarea.setSelectionRange(end, end);
      });
    },
    onError: (error: DictationError) => {
      if (error === 'permission') {
        toast.error(t('dictation.permissionDenied'));
      } else if (error === 'unsupported') {
        toast.error(t('dictation.unsupported'));
      } else {
        toast.error(t('dictation.failed'));
      }
    },
  });

  return {
    dictation,
    canDictate,
    start: () => {
      baseRef.current = message.trim();
      void dictation.start();
    },
  };
}
