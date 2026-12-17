import { forwardRef } from 'react';
import { AGENT_MENTION_CHIP_CLASS, splitAgentMentions } from './agent-mention';

/**
 * Drawn behind the composer's textarea while it holds a mention: the same
 * text in the same place, with each `@"Agent Name"` as a chip. The textarea's
 * own text is transparent then, so typing, the caret and selection stay
 * native. Every character keeps its width, so lines wrap as in the textarea:
 * the hidden quotes become the chip's padding.
 */
export const AgentMentionBackdrop = forwardRef<
  HTMLDivElement,
  { text: string; className: string }
>(function AgentMentionBackdrop({ text, className }, ref) {
  return (
    <div
      ref={ref}
      aria-hidden
      data-testid="agent-mention-backdrop"
      className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap [overflow-wrap:break-word] ${className}`}
    >
      {splitAgentMentions(text).map((segment, index) =>
        segment.kind === 'text' ? (
          segment.text
        ) : (
          <span key={index} className={AGENT_MENTION_CHIP_CLASS}>
            {/* `@"` keeps its width; the @ sits next to the name. */}
            <span className="relative">
              <span className="invisible">@&quot;</span>
              <span className="absolute right-0">@</span>
            </span>
            {segment.name}
            <span className="invisible">&quot;</span>
          </span>
        ),
      )}
      {/* A trailing newline only takes up a line with something after it. */}
      {text.endsWith('\n') ? '​' : null}
    </div>
  );
});
