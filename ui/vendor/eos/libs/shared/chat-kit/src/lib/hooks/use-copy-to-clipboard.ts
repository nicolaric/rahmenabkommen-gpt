import { useCallback, useEffect, useRef, useState } from 'react';

const COPIED_FOR_MS = 2000;

/**
 * Copies text and remembers what was copied for a moment, so the button can
 * say so. `key` tells several copy buttons of one component apart.
 */
export function useCopyToClipboard() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timeoutRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    },
    [],
  );

  /**
   * With `html`, both flavours go out where the browser allows it: rich
   * editors paste the formatting, plain-text fields get `text`.
   */
  const copy = useCallback(
    async (
      text: string | null | undefined,
      { key = '', html }: { key?: string; html?: string } = {},
    ) => {
      if (!text) return false;
      try {
        if (html && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([html], { type: 'text/html' }),
              'text/plain': new Blob([text], { type: 'text/plain' }),
            }),
          ]);
        } else {
          await navigator.clipboard.writeText(text);
        }
      } catch {
        // Clipboard access can be refused; the text stays selectable.
        return false;
      }
      setCopiedKey(key);
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, COPIED_FOR_MS);
      return true;
    },
    [],
  );

  return {
    copy,
    /** Whether `key` (or the only copy button) was just copied. */
    isCopied: (key = '') => copiedKey === key,
  };
}
