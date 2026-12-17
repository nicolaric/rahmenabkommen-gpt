import { BLOCK_START_TAGS } from './generative-ui/parse';

/**
 * The text of a deltos being written, plain, for its card: layout blocks
 * (charts, maps…), source markers and Markdown marks left out. Like
 * `excerpt` in `common.deltos_rules`, which makes the card of a version.
 */
export function plainDeltosText(body: string): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const kept: string[] = [];
  let inFence = false;
  let openBlock: string | null = null;
  for (const line of lines) {
    if (/^\s{0,3}(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (openBlock) {
      if (line.includes(`</${openBlock}`)) openBlock = null;
      continue;
    }
    const start = /^\s{0,3}<([a-z]+)\b/.exec(line);
    if (start && (BLOCK_START_TAGS as readonly string[]).includes(start[1])) {
      const tag = start[1];
      const closed =
        line.includes(`</${tag}`) || /\/>\s*$/.test(line.trimEnd());
      if (!closed) openBlock = tag;
      continue;
    }
    if (/^\s*\|?\s*:?-{3,}/.test(line)) continue;
    const text = line
      .replace(/^\s{0,3}#{1,6}\s+/, '')
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '• ')
      .replace(/\s*\[(?:Doc|Brain) \d+\]/g, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<\/?[a-z][^>]*>?/g, '')
      .replace(/(\*\*|__|\*|_|`|~~)/g, '')
      .replace(/\|/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) kept.push(text);
  }
  return kept.join('\n');
}

/** A body with its source markers left out, for a page still being written. */
export function withoutMarkers(body: string): string {
  return body.replace(/\s*\[(?:Doc|Brain) \d+\]/g, '');
}
