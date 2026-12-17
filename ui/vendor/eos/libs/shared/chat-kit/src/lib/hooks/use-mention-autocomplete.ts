import type { AvailableAgent } from '@yeos/data-access/api';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { splitAgentMentions } from '../components/agent-mention';

/**
 * `@agent` mentions in the composer: which agents match the mention at the
 * caret, the highlighted one, and inserting the picked one as `@"Name"`.
 */
export function useMentionAutocomplete({
  agents,
  message,
  setMessage,
  textareaRef,
}: {
  agents: AvailableAgent[];
  message: string;
  setMessage: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [mentionStartIndex, setMentionStartIndex] = useState<number | null>(
    null,
  );
  const [mentionQuery, setMentionQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const suppressMentionUpdateRef = useRef(false);

  const activeAgents = useMemo(
    () => agents.filter((agent) => agent.status === 'active'),
    [agents],
  );

  const filteredAgents = useMemo(() => {
    if (mentionStartIndex === null) return [];
    const query = mentionQuery.trim().toLowerCase();
    if (!query) return activeAgents;
    return activeAgents.filter((agent) =>
      agent.name.toLowerCase().includes(query),
    );
  }, [activeAgents, mentionQuery, mentionStartIndex]);

  const isOpen = mentionStartIndex !== null && filteredAgents.length > 0;

  const clear = useCallback(() => {
    setMentionStartIndex(null);
    setMentionQuery('');
    setHighlightedIndex(0);
  }, []);

  /** Reads the mention, if any, that ends at the caret. */
  const update = useCallback(
    (nextValue: string, cursorPosition: number | null) => {
      if (cursorPosition === null) {
        clear();
        return;
      }

      const textBeforeCursor = nextValue.slice(0, cursorPosition);
      const lastAtIndex = textBeforeCursor.lastIndexOf('@');

      if (lastAtIndex === -1) {
        clear();
        return;
      }

      const charBeforeAt =
        lastAtIndex > 0 ? textBeforeCursor[lastAtIndex - 1] : '';
      if (lastAtIndex > 0 && !/\s/.test(charBeforeAt)) {
        clear();
        return;
      }

      const mentionText = textBeforeCursor.slice(lastAtIndex + 1);
      if (/\s/.test(mentionText)) {
        clear();
        return;
      }

      setMentionStartIndex(lastAtIndex);
      setMentionQuery(mentionText);
    },
    [clear],
  );

  useEffect(() => {
    if (!textareaRef.current) return;
    if (suppressMentionUpdateRef.current) {
      suppressMentionUpdateRef.current = false;
      return;
    }
    update(message, textareaRef.current.selectionStart);
  }, [message, update, textareaRef]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [mentionQuery, mentionStartIndex]);

  const select = (agent: AvailableAgent) => {
    if (mentionStartIndex === null) return;
    const textarea = textareaRef.current;
    const cursorPosition = textarea?.selectionStart ?? message.length;
    const selectionEnd = textarea?.selectionEnd ?? cursorPosition;
    const before = message.slice(0, mentionStartIndex);
    const after = message.slice(selectionEnd);
    const mentionText = `@"${agent.name}"`;
    const nextValue = `${before}${mentionText}${after}`;
    suppressMentionUpdateRef.current = true;
    setMessage(nextValue);
    clear();

    requestAnimationFrame(() => {
      if (!textarea) return;
      const nextCursor = before.length + mentionText.length;
      textarea.focus();
      textarea.setSelectionRange(nextCursor, nextCursor);
    });
  };

  // Starts a mention at the caret, as typing "@" would, which opens the
  // agent dropdown.
  const start = () => {
    const textarea = textareaRef.current;
    const startIndex = textarea?.selectionStart ?? message.length;
    const end = textarea?.selectionEnd ?? startIndex;
    const before = message.slice(0, startIndex);
    // A mention only starts after whitespace or at the beginning.
    const prefix = before && !/\s$/.test(before) ? ' ' : '';
    const nextValue = `${before}${prefix}@${message.slice(end)}`;
    const nextCursor = before.length + prefix.length + 1;
    suppressMentionUpdateRef.current = true;
    setMessage(nextValue);
    requestAnimationFrame(() => {
      const current = textareaRef.current;
      if (!current) return;
      current.focus();
      current.setSelectionRange(nextCursor, nextCursor);
      update(nextValue, nextCursor);
    });
  };

  // Backspace right after a mention removes all of it: its quotes are not
  // shown, so deleting one of them would only leave a broken mention.
  const removeMentionBeforeCaret = (
    event: KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key !== 'Backspace') return false;
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    const textarea = textareaRef.current;
    if (!textarea || textarea.selectionStart !== textarea.selectionEnd) {
      return false;
    }
    const caret = textarea.selectionStart;
    let end = 0;
    for (const segment of splitAgentMentions(message)) {
      end += segment.text.length;
      if (end < caret) continue;
      if (end > caret || segment.kind !== 'mention') return false;
      event.preventDefault();
      const start = end - segment.text.length;
      suppressMentionUpdateRef.current = true;
      setMessage(message.slice(0, start) + message.slice(end));
      requestAnimationFrame(() => {
        textarea.setSelectionRange(start, start);
      });
      return true;
    }
    return false;
  };

  // The caret never stops inside a mention, where it would sit between
  // hidden quotes: it moves on to the mention's edge in the direction it was
  // going, and a selection that reaches into a mention takes all of it.
  const lastCaretRef = useRef(0);
  const keepCaretOutOfMentions = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const { selectionStart, selectionEnd } = textarea;
    const collapsed = selectionStart === selectionEnd;
    let nextStart = selectionStart;
    let nextEnd = selectionEnd;
    let end = 0;
    for (const segment of splitAgentMentions(textarea.value)) {
      const start = end;
      end += segment.text.length;
      if (segment.kind !== 'mention') continue;
      if (collapsed) {
        if (selectionStart > start && selectionStart < end) {
          nextStart = nextEnd =
            selectionStart < lastCaretRef.current ? start : end;
        }
        continue;
      }
      if (selectionStart > start && selectionStart < end) nextStart = start;
      if (selectionEnd > start && selectionEnd < end) nextEnd = end;
    }
    if (nextStart !== selectionStart || nextEnd !== selectionEnd) {
      textarea.setSelectionRange(
        nextStart,
        nextEnd,
        textarea.selectionDirection,
      );
      // The caret was read where it stopped inside the mention, right after
      // its "@", which opens the dropdown; read it again where it is now.
      update(textarea.value, nextStart === nextEnd ? nextStart : null);
    }
    lastCaretRef.current = nextStart === nextEnd ? nextStart : nextEnd;
  };

  /** Moves through and picks from the open dropdown; true when it did. */
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isOpen) return removeMentionBeforeCaret(event);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        prev + 1 >= filteredAgents.length ? 0 : prev + 1,
      );
      return true;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        prev - 1 < 0 ? filteredAgents.length - 1 : prev - 1,
      );
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      select(filteredAgents[highlightedIndex]);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      clear();
      return true;
    }
    return false;
  };

  return {
    activeAgents,
    filteredAgents,
    isOpen,
    highlightedIndex,
    update,
    select,
    start,
    handleKeyDown,
    keepCaretOutOfMentions,
  };
}
