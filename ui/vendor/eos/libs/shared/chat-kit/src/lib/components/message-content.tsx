import { citedImageUrl, citedWebImageUrl } from '@yeos/data-access/api';
import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';
import './katex-overrides.css';
import './streaming-words.css';
import { monotonicNow } from '../utils/monotonic-now';
import { GenerativeUiBlock } from './generative-ui/generative-ui-block';
import { usePrintMode } from './generative-ui/print-context';
import {
  createImageResolver,
  ImageResolverContext,
} from './generative-ui/image-block';
import { rehypeNumericTableColumns } from './numeric-table-columns';
import { rehypeStreamWords } from './rehype-stream-words';
import {
  maskIncompleteInlineMarkup,
  splitStreamingContent,
} from './streaming-markdown';

/** URL of an image extracted from a document, served by the files API. */
export const extractedImageUrl = (
  citation: any,
  organizationId: string | undefined,
  workspaceId: string | undefined,
): string | null =>
  citation?.content_type === 'image' && citation.file_id && citation.image_id
    ? citedImageUrl(citation.file_id, citation.image_id, organizationId, {
        workspaceId,
      })
    : null;

export type MarkdownComponents = React.ComponentProps<
  typeof Markdown
>['components'];

type MarkdownSegmentProps = {
  content: string;
  /** For the streaming tail: ms since the character at an offset appeared. */
  wordAge?: (offset: number) => number;
  citations?: any[];
  components: MarkdownComponents;
  citationContextVersion: unknown;
  streaming?: boolean;
};

type MessageContentProps = MarkdownSegmentProps & {
  /** Where pictures cited in UI blocks are served from. */
  organizationId?: string;
  workspaceId?: string;
  /** The saved message, whose cited web pages' pictures the API serves. */
  messageId?: string;
  /**
   * Where a cited web or tool picture is served when the content is not a
   * message (a deltos version serves its own); overrides `messageId`.
   */
  webImageUrl?: (displayRef: string) => string | null;
  /**
   * Where a picture from a document is served, when not by the API (a PDF
   * print carries its pictures inline).
   */
  documentImageUrl?: (displayRef: string) => string | null;
};

// Revealing a short run on each animation frame prevents a large SSE chunk
// from appearing as a single, jarring jump, while still catching up quickly
// enough to stay close to the incoming stream.
const STREAM_REVEAL_CHARACTERS_PER_SECOND = 480;

function useSmoothedStreamingText(content: string, streaming: boolean) {
  const [displayedContent, setDisplayedContent] = useState(content);
  const displayedContentRef = useRef(content);
  const targetContentRef = useRef(content);
  const frameRef = useRef<number | null>(null);
  const previousFrameTimeRef = useRef<number | null>(null);

  const cancelFrame = React.useCallback(() => {
    if (frameRef.current == null || typeof window === 'undefined') return;

    if (typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(frameRef.current);
    } else {
      window.clearTimeout(frameRef.current);
    }
    frameRef.current = null;
  }, []);

  const revealNextFrame = React.useCallback((timestamp: number) => {
    frameRef.current = null;
    const current = displayedContentRef.current;
    const target = targetContentRef.current;
    if (current === target) return;

    const elapsed = Math.max(
      16,
      timestamp - (previousFrameTimeRef.current ?? timestamp - 16),
    );
    previousFrameTimeRef.current = timestamp;
    const charactersToReveal = Math.max(
      1,
      Math.ceil((elapsed / 1000) * STREAM_REVEAL_CHARACTERS_PER_SECOND),
    );
    const next = target.slice(0, current.length + charactersToReveal);
    displayedContentRef.current = next;
    setDisplayedContent(next);
  }, []);

  const scheduleFrame = React.useCallback(() => {
    if (frameRef.current != null || typeof window === 'undefined') return;

    if (typeof window.requestAnimationFrame === 'function') {
      frameRef.current = window.requestAnimationFrame(revealNextFrame);
    } else {
      frameRef.current = window.setTimeout(
        () => revealNextFrame(Date.now()),
        16,
      );
    }
  }, [revealNextFrame]);

  useEffect(() => {
    targetContentRef.current = content;

    // Completed messages and replacement text must remain immediately
    // accurate. Streaming content is append-only; a different prefix means a
    // retry or edit replaced it, so it should not animate from stale text.
    if (!streaming || !content.startsWith(displayedContentRef.current)) {
      cancelFrame();
      previousFrameTimeRef.current = null;
      displayedContentRef.current = content;
      setDisplayedContent(content);
      return;
    }

    if (content !== displayedContentRef.current) {
      scheduleFrame();
    }
  }, [cancelFrame, content, scheduleFrame, streaming]);

  useEffect(() => {
    if (displayedContentRef.current !== targetContentRef.current) {
      scheduleFrame();
    }
  }, [displayedContent, scheduleFrame]);

  useEffect(() => cancelFrame, [cancelFrame]);

  return displayedContent;
}

const MarkdownSegment = React.memo(
  ({ content, components, streaming, wordAge }: MarkdownSegmentProps) => (
    // The mutable tail is parsed on every token so formatting appears as it
    // streams rather than only when a blank line commits the paragraph.
    // Delimiters the stream has opened but not closed are masked first, so a
    // half-written `**bo` reads as plain text instead of flashing its markers.
    // Only the streaming tail wraps its words for the fade-in; finished
    // segments render plain text.
    <Markdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={
        streaming
          ? [
              rehypeKatex,
              rehypeNumericTableColumns,
              [rehypeStreamWords, { ageAt: wordAge }],
            ]
          : [rehypeKatex, rehypeNumericTableColumns]
      }
      components={components}
    >
      {streaming ? maskIncompleteInlineMarkup(content) : content}
    </Markdown>
  ),
  (previous, next) =>
    previous.content === next.content &&
    previous.citations === next.citations &&
    previous.citationContextVersion === next.citationContextVersion &&
    previous.streaming === next.streaming,
);

// A finished block is frozen like a finished Markdown segment; only the block
// that is still streaming re-renders as tokens arrive.
const UiSegment = React.memo(
  ({ content, components, streaming }: MarkdownSegmentProps) => (
    <GenerativeUiBlock
      source={content}
      components={components}
      streaming={streaming}
    />
  ),
  (previous, next) =>
    previous.content === next.content &&
    previous.citations === next.citations &&
    previous.citationContextVersion === next.citationContextVersion &&
    previous.streaming === next.streaming,
);

type RevealMark = { length: number; time: number };

/**
 * Remembers when each part of a streaming text first became visible, so the
 * word fade-in can tell new words from ones already shown, even when the
 * paragraph is re-rendered from scratch. Text present when streaming starts,
 * or text that replaced an earlier version, counts as already shown.
 */
function useRevealAges(text: string) {
  const marksRef = useRef<RevealMark[] | null>(null);
  const textRef = useRef('');
  if (marksRef.current === null || !text.startsWith(textRef.current)) {
    marksRef.current = [{ length: text.length, time: -Infinity }];
  } else if (text.length > textRef.current.length) {
    marksRef.current.push({ length: text.length, time: monotonicNow() });
  }
  textRef.current = text;

  const marks = marksRef.current;
  // One clock reading per render, so words revealed together get exactly the
  // same age and can be staggered as a batch.
  const now = monotonicNow();
  return (index: number) => {
    const mark = marks.find((entry) => entry.length > index);
    return mark ? now - mark.time : 0;
  };
}

/** An answer's text: Markdown and generative UI blocks, revealed smoothly. */
export function MessageContent({
  content,
  citations,
  components,
  citationContextVersion,
  streaming = false,
  organizationId,
  workspaceId,
  messageId,
  webImageUrl,
  documentImageUrl,
}: MessageContentProps) {
  const displayedContent = useSmoothedStreamingText(content, streaming);
  const resolveImage = React.useMemo(
    () =>
      createImageResolver(citations, {
        documentImage: (citation) =>
          documentImageUrl
            ? documentImageUrl(citation.display_ref)
            : extractedImageUrl(citation, organizationId, workspaceId),
        webImage: (citation) =>
          webImageUrl
            ? webImageUrl(citation.display_ref)
            : messageId
              ? citedWebImageUrl(
                  messageId,
                  citation.display_ref,
                  organizationId,
                  {
                    workspaceId,
                  },
                )
              : null,
      }),
    [
      citations,
      messageId,
      organizationId,
      workspaceId,
      webImageUrl,
      documentImageUrl,
    ],
  );
  const revealAge = useRevealAges(displayedContent);
  // In a print, each top-level block is marked so the document renderer can
  // picture it on its own (Word export); the n-th block of the body.
  const print = usePrintMode();
  let blockIndex = 0;
  const segments = React.useMemo(
    () => splitStreamingContent(displayedContent, streaming),
    [displayedContent, streaming],
  );

  return (
    <ImageResolverContext.Provider value={resolveImage}>
      {segments.map((segment, index) => {
        const Segment = segment.type === 'ui' ? UiSegment : MarkdownSegment;
        const isStreamingTail =
          streaming &&
          index === segments.length - 1 &&
          (segment.type === 'markdown' || !segment.closed);
        // The tail is a suffix of the displayed text; offsets inside it map
        // to the message by its start position.
        const tailStart =
          isStreamingTail && segment.type === 'markdown'
            ? displayedContent.lastIndexOf(segment.text)
            : -1;
        const element = (
          <Segment
            key={`${segment.type}-${index}`}
            content={segment.type === 'ui' ? segment.source : segment.text}
            citations={citations}
            components={components}
            citationContextVersion={citationContextVersion}
            streaming={isStreamingTail}
            wordAge={
              tailStart >= 0
                ? (offset) => revealAge(tailStart + offset)
                : undefined
            }
          />
        );
        if (!print || segment.type !== 'ui') return element;
        return (
          <div
            key={`print-${index}`}
            data-print-block={blockIndex++}
            data-print-tag={/^\s*<([a-z]+)/i.exec(segment.source)?.[1] ?? ''}
          >
            {element}
          </div>
        );
      })}
    </ImageResolverContext.Provider>
  );
}
