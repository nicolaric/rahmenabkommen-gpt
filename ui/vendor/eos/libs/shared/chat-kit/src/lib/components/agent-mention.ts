/**
 * Agent mentions in a question. The composer writes a picked agent as
 * `@"Agent Name"`, which is what the backend resolves; these helpers find
 * those mentions so they can be shown as a chip instead of quoted text.
 */

/** `@"Agent Name"` at the start of the text or after whitespace. */
const AGENT_MENTION = /(^|\s)@"([^"\n]+)"/g;

export type MentionSegment =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; name: string; text: string };

/** The text split into plain runs and mentions; joined, they give it back. */
export function splitAgentMentions(text: string): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(AGENT_MENTION)) {
    const start = (match.index ?? 0) + match[1].length;
    if (start > last) {
      segments.push({ kind: 'text', text: text.slice(last, start) });
    }
    const end = start + match[0].length - match[1].length;
    segments.push({
      kind: 'mention',
      name: match[2],
      text: text.slice(start, end),
    });
    last = end;
  }
  if (last < text.length) {
    segments.push({ kind: 'text', text: text.slice(last) });
  }
  return segments;
}

/**
 * The look of a mention chip, shared by the composer and sent questions. No
 * font weight or spacing here: in the composer every character must keep the
 * width it has in the textarea, or the caret drifts from the text.
 */
export const AGENT_MENTION_CHIP_CLASS =
  'rounded-md bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] text-[var(--primary)]';

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

/** Elements whose text is shown as written, never as a mention. */
const VERBATIM = new Set(['code', 'pre', 'a']);

/**
 * Rehype step: each `@"Agent Name"` in the text becomes
 * `<span data-agent-mention>@Agent Name</span>`, styled as a chip.
 */
export function rehypeAgentMentions() {
  const walk = (node: HastNode) => {
    if (!node.children) return;
    if (node.type === 'element' && VERBATIM.has(node.tagName ?? '')) return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== 'text' || !child.value?.includes('@"')) {
        walk(child);
        return [child];
      }
      return splitAgentMentions(child.value).map(
        (segment): HastNode =>
          segment.kind === 'text'
            ? { type: 'text', value: segment.text }
            : {
                type: 'element',
                tagName: 'span',
                properties: {
                  className: `${AGENT_MENTION_CHIP_CLASS} px-1 py-0.5 font-medium whitespace-nowrap`,
                  dataAgentMention: segment.name,
                },
                children: [{ type: 'text', value: `@${segment.name}` }],
              },
      );
    });
  };
  return (tree: HastNode) => walk(tree);
}
