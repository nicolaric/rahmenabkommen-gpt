/**
 * Markdown ⇄ editor document for a deltos.
 *
 * Markdown → editor: the layout blocks are split out first with the chat's own
 * `splitUiBlocks`, and the Markdown between them is parsed with the chat's
 * remark setup (GFM and math). Every layout block becomes one atomic node that
 * keeps its source text verbatim; Markdown the schema cannot hold (HTML, math,
 * footnotes, task lists outside a checklist block …) becomes an atomic node
 * with its source too, so nothing is lost.
 *
 * Editor → Markdown: a small serializer that writes block nodes back verbatim
 * and the rest in the agent's style (`-` bullets, `**bold**`, `*italic*`,
 * `| a | b |` tables). A top-level block whose content did not change is
 * written back as its original source, so an edit only touches what the
 * member changed, and a document that did not change comes back byte-equal.
 */
import type { JSONContent } from '@tiptap/react';
import type * as Md from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { splitUiBlocks } from '../generative-ui/parse';

/** A layout block (`<map>`, `<grid>`, `<checklist>` …), kept verbatim. */
export const LAYOUT_BLOCK = 'deltosBlock';
/** Markdown the schema cannot hold, kept verbatim. */
export const MARKDOWN_BLOCK = 'markdownSource';
/** A `[Doc N]`, `[Brain N]`, `[Rule N]` or `[r-…]` marker. */
export const CITATION = 'citation';
/** Inline Markdown the schema cannot hold (HTML, math, pictures …). */
export const MARKDOWN_INLINE = 'markdownInline';

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

/** The chat's citation markers, as `use-markdown-components` finds them. */
const CITATION_PATTERN =
  /\[(?:Doc|Brain|Rule) \d+\]|\[r-[0-9a-f]{4,32}(?:\s*[,;]\s*r-[0-9a-f]{4,32})*\]/gi;

/** Links a member may make and the editor keeps as links. */
export function isAllowedHref(href: string): boolean {
  return /^(?:https:\/\/|mailto:)\S/i.test(href.trim());
}

/** The body as the API compares it: line endings and trailing spaces. */
export function normalizeBody(body: string): string {
  return body
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

class Unsupported extends Error {}

type Mark = { type: string; attrs?: Record<string, unknown> };

type Slice = (node: Md.Node) => string;

function sliceOf(source: string): Slice {
  return (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start == null || end == null) throw new Unsupported();
    return source.slice(start, end);
  };
}

function withMarks(node: JSONContent, marks: Mark[]): JSONContent {
  return marks.length ? { ...node, marks: [...marks] } : node;
}

function textWithCitations(text: string, marks: Mark[]): JSONContent[] {
  const out: JSONContent[] = [];
  let last = 0;
  for (const match of text.matchAll(CITATION_PATTERN)) {
    const at = match.index ?? 0;
    if (at > last) {
      out.push(withMarks({ type: 'text', text: text.slice(last, at) }, marks));
    }
    out.push(withMarks({ type: CITATION, attrs: { label: match[0] } }, marks));
    last = at + match[0].length;
  }
  if (last < text.length) {
    out.push(withMarks({ type: 'text', text: text.slice(last) }, marks));
  }
  return out;
}

function rawInline(node: Md.Node, marks: Mark[], slice: Slice): JSONContent {
  const source = slice(node);
  // A multi-line inline source cannot be re-indented safely in a list.
  if (source.includes('\n')) throw new Unsupported();
  return withMarks({ type: MARKDOWN_INLINE, attrs: { source } }, marks);
}

function inline(
  nodes: Md.PhrasingContent[],
  marks: Mark[],
  slice: Slice,
): JSONContent[] {
  return nodes.flatMap((node): JSONContent[] => {
    switch (node.type) {
      case 'text':
        return textWithCitations(node.value, marks);
      case 'strong':
        return inline(node.children, [...marks, { type: 'bold' }], slice);
      case 'emphasis':
        return inline(node.children, [...marks, { type: 'italic' }], slice);
      case 'delete':
        return inline(node.children, [...marks, { type: 'strike' }], slice);
      case 'inlineCode':
        return node.value
          ? [
              {
                type: 'text',
                text: node.value,
                marks: [...marks, { type: 'code' }],
              },
            ]
          : [rawInline(node, marks, slice)];
      case 'link':
        if (!isAllowedHref(node.url) || node.title || !node.children.length) {
          return [rawInline(node, marks, slice)];
        }
        return inline(
          node.children,
          [...marks, { type: 'link', attrs: { href: node.url } }],
          slice,
        );
      case 'break':
        return [{ type: 'hardBreak' }];
      default:
        return [rawInline(node, marks, slice)];
    }
  });
}

function paragraphOf(content: JSONContent[]): JSONContent {
  return content.length
    ? { type: 'paragraph', content }
    : { type: 'paragraph' };
}

function block(node: Md.RootContent, slice: Slice): JSONContent {
  switch (node.type) {
    case 'paragraph':
      return paragraphOf(inline(node.children, [], slice));
    case 'heading': {
      const content = inline(node.children, [], slice);
      return {
        type: 'heading',
        attrs: { level: node.depth },
        ...(content.length ? { content } : {}),
      };
    }
    case 'thematicBreak':
      return { type: 'horizontalRule' };
    case 'blockquote':
      return {
        type: 'blockquote',
        content: node.children.length
          ? node.children.map((child) => block(child, slice))
          : [{ type: 'paragraph' }],
      };
    case 'list':
      return {
        type: node.ordered ? 'orderedList' : 'bulletList',
        ...(node.ordered ? { attrs: { start: node.start ?? 1 } } : {}),
        content: node.children.map((item) => {
          // Task lists live only in checklist blocks.
          if (item.checked != null) throw new Unsupported();
          if (!item.children.length) {
            return { type: 'listItem', content: [{ type: 'paragraph' }] };
          }
          if (item.children[0].type !== 'paragraph') throw new Unsupported();
          return {
            type: 'listItem',
            content: item.children.map((child) => block(child, slice)),
          };
        }),
      };
    case 'table': {
      const width = Math.max(
        ...node.children.map((row) => row.children.length),
      );
      return {
        type: 'table',
        attrs: {
          align: Array.from({ length: width }, (_, index) => {
            const align = node.align?.[index];
            return align ?? '';
          }).join(','),
        },
        content: node.children.map((row, rowIndex) => ({
          type: 'tableRow',
          content: Array.from({ length: width }, (_, index) => {
            const cell = row.children[index];
            return {
              type: rowIndex === 0 ? 'tableHeader' : 'tableCell',
              content: [
                paragraphOf(cell ? inline(cell.children, [], slice) : []),
              ],
            };
          }),
        })),
      };
    }
    case 'code':
      if (node.meta) throw new Unsupported();
      return {
        type: 'codeBlock',
        attrs: { language: node.lang ?? null },
        ...(node.value
          ? { content: [{ type: 'text', text: node.value }] }
          : {}),
      };
    default:
      throw new Unsupported();
  }
}

/** A top-level node with the source it was read from. */
type SourcedNode = { node: JSONContent; source: string };

function parseMarkdown(text: string): SourcedNode[] {
  const tree = processor.parse(text) as Md.Root;
  const slice = sliceOf(text);
  return tree.children.map((child) => {
    const source = slice(child);
    try {
      return { node: block(child, slice), source };
    } catch (error) {
      if (!(error instanceof Unsupported)) throw error;
      return { node: { type: MARKDOWN_BLOCK, attrs: { source } }, source };
    }
  });
}

/** The editor document for a body, and each block's original source. */
export function markdownToDoc(body: string): {
  doc: JSONContent;
  sources: Map<string, string>;
} {
  const text = body.replace(/\r\n/g, '\n');
  const nodes: SourcedNode[] = [];
  for (const segment of splitUiBlocks(text)) {
    if (segment.type === 'ui') {
      const source = segment.source.replace(/\s+$/, '');
      nodes.push({ node: { type: LAYOUT_BLOCK, attrs: { source } }, source });
    } else if (segment.text.trim()) {
      nodes.push(...parseMarkdown(segment.text));
    }
  }
  const sources = new Map<string, string>();
  for (const { node, source } of nodes) {
    const written = serializeBlock(node);
    if (written && !sources.has(written)) sources.set(written, source);
  }
  return {
    doc: {
      type: 'doc',
      content: nodes.length
        ? nodes.map(({ node }) => node)
        : [{ type: 'paragraph' }],
    },
    sources,
  };
}

// ---------------------------------------------------------------------------
// Editor → Markdown

const MARK_ORDER = ['link', 'bold', 'italic', 'strike'];

function sortedMarks(node: JSONContent): Mark[] {
  return (node.marks ?? [])
    .filter((mark) => MARK_ORDER.includes(mark.type))
    .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));
}

function sameMark(a: Mark, b: Mark): boolean {
  return (
    a.type === b.type &&
    (a.type !== 'link' || a.attrs?.['href'] === b.attrs?.['href'])
  );
}

function hasMark(node: JSONContent | undefined, type: string): boolean {
  return Boolean(node?.marks?.some((mark) => mark.type === type));
}

function linkHref(node: JSONContent | undefined): string | null {
  const link = node?.marks?.find((mark) => mark.type === 'link');
  const href = link?.attrs?.['href'];
  return typeof href === 'string' ? href : null;
}

function opener(mark: Mark): string {
  switch (mark.type) {
    case 'link':
      return '[';
    case 'bold':
      return '**';
    case 'italic':
      return '*';
    default:
      return '~~';
  }
}

function closer(mark: Mark): string {
  switch (mark.type) {
    case 'link': {
      const href = String(mark.attrs?.['href'] ?? '');
      return /[\s()<>]/.test(href) ? `](<${href}>)` : `](${href})`;
    }
    case 'bold':
      return '**';
    case 'italic':
      return '*';
    default:
      return '~~';
  }
}

const LINE_START =
  /^([ \t]*)(#{1,6}(?=[ \t]|$)|>|[+-](?=[ \t]|$)|-{2,}[ \t]*$|={2,}[ \t]*$|\d{1,9}[.)](?=[ \t]|$))/;

function escapeLineStart(line: string): string {
  return line.replace(LINE_START, (_all, space: string, token: string) => {
    const digits = token.match(/^(\d+)([.)])$/);
    return digits ? `${space}${digits[1]}\\${digits[2]}` : `${space}\\${token}`;
  });
}

function escapeText(text: string, atLineStart: boolean, inTable: boolean) {
  let escaped = text
    .replace(/[\\`*~[\]$]/g, '\\$&')
    // `_` only opens emphasis at a word boundary.
    .replace(/_/g, (match, offset: number, whole: string) =>
      /[\p{L}\p{N}]/u.test(whole[offset - 1] ?? '') &&
      /[\p{L}\p{N}]/u.test(whole[offset + 1] ?? '')
        ? match
        : '\\_',
    )
    .replace(/<(?=[A-Za-z/!?])/g, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&');
  if (inTable) escaped = escaped.replace(/\|/g, '\\|');
  return escaped
    .split('\n')
    .map((line, index) =>
      index > 0 || atLineStart ? escapeLineStart(line) : line,
    )
    .join('\n');
}

function codeSpan(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = '`'.repeat(longest + 1);
  const pad = longest > 0 || /^\s|\s$/.test(text) ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** A link whose text is its address, written as a bare autolink. */
function isBareLink(
  node: JSONContent,
  previous: JSONContent | undefined,
  next: JSONContent | undefined,
): boolean {
  const href = linkHref(node);
  if (!href || node.type !== 'text' || hasMark(node, 'code')) return false;
  if (linkHref(previous) === href || linkHref(next) === href) return false;
  const text = node.text ?? '';
  return (
    (text === href && /^https:\/\/[^\s<>]+$/.test(href)) ||
    (`mailto:${text}` === href && /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(text))
  );
}

function serializeInline(
  nodes: JSONContent[] | undefined,
  inTable = false,
): string {
  let out = '';
  const stack: Mark[] = [];
  const close = (keep: number) => {
    while (stack.length > keep) {
      const mark = stack.pop() as Mark;
      const space = out.match(/[ \t]*$/)?.[0] ?? '';
      out = out.slice(0, out.length - space.length) + closer(mark) + space;
    }
  };
  const list = nodes ?? [];
  list.forEach((node, index) => {
    const bare = isBareLink(node, list[index - 1], list[index + 1]);
    const marks = sortedMarks(node).filter(
      (mark) => !(bare && mark.type === 'link'),
    );
    let keep = 0;
    while (
      keep < stack.length &&
      keep < marks.length &&
      sameMark(stack[keep], marks[keep])
    ) {
      keep += 1;
    }
    close(keep);
    let text = node.type === 'text' ? (node.text ?? '') : '';
    if (marks.length > keep && node.type === 'text') {
      const space = text.match(/^[ \t]*/)?.[0] ?? '';
      out += space;
      text = text.slice(space.length);
    }
    for (const mark of marks.slice(keep)) {
      out += opener(mark);
      stack.push(mark);
    }
    switch (node.type) {
      case 'text':
        if (hasMark(node, 'code')) out += codeSpan(text);
        else if (bare) out += text;
        else out += escapeText(text, out === '' || out.endsWith('\n'), inTable);
        break;
      case 'hardBreak':
        out += inTable ? ' ' : '\\\n';
        break;
      case CITATION:
        out += String(node.attrs?.['label'] ?? '');
        break;
      case MARKDOWN_INLINE:
        out += String(node.attrs?.['source'] ?? '');
        break;
      default:
        break;
    }
  });
  close(0);
  return inTable ? out.replace(/\n/g, ' ') : out;
}

function indent(text: string, prefix: string): string {
  const pad = ' '.repeat(prefix.length);
  return text
    .split('\n')
    .map((line, index) =>
      index === 0 ? `${prefix}${line}` : line ? `${pad}${line}` : line,
    )
    .join('\n')
    .replace(/[ \t]+$/, '');
}

function serializeItem(item: JSONContent): string {
  const children = item.content ?? [];
  let out = '';
  children.forEach((child, index) => {
    const written = serializeBlock(child);
    if (index > 0) {
      out +=
        child.type === 'bulletList' || child.type === 'orderedList'
          ? '\n'
          : '\n\n';
    }
    out += written;
  });
  return out;
}

function cellText(cell: JSONContent): string {
  return (cell.content ?? [])
    .map((paragraph) => serializeInline(paragraph.content, true))
    .filter(Boolean)
    .join(' ')
    .trim();
}

function delimiter(align: string): string {
  switch (align) {
    case 'left':
      return ':---';
    case 'center':
      return ':---:';
    case 'right':
      return '---:';
    default:
      return '---';
  }
}

function serializeTable(table: JSONContent): string {
  const rows = (table.content ?? []).map((row) =>
    (row.content ?? []).map(cellText),
  );
  if (!rows.length) return '';
  const width = Math.max(1, ...rows.map((row) => row.length));
  const aligns = String(table.attrs?.['align'] ?? '').split(',');
  const line = (cells: string[]) =>
    `| ${Array.from({ length: width }, (_, index) => cells[index] ?? '').join(' | ')} |`.replace(
      /  +\|/g,
      ' |',
    );
  return [
    line(rows[0]),
    `| ${Array.from({ length: width }, (_, index) => delimiter(aligns[index] ?? '')).join(' | ')} |`,
    ...rows.slice(1).map(line),
  ].join('\n');
}

function serializeBlock(node: JSONContent): string {
  switch (node.type) {
    case 'paragraph':
      return serializeInline(node.content);
    case 'heading': {
      const text = serializeInline(node.content).replace(/ #+$/, (m) =>
        m.replace(/#/g, '\\#'),
      );
      const level = Math.min(
        6,
        Math.max(1, Number(node.attrs?.['level'] ?? 1)),
      );
      return text ? `${'#'.repeat(level)} ${text}` : '';
    }
    case 'blockquote': {
      const inner = (node.content ?? [])
        .map(serializeBlock)
        .filter(Boolean)
        .join('\n\n');
      return inner
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    }
    case 'bulletList':
      return (node.content ?? [])
        .map((item) => indent(serializeItem(item), '- '))
        .join('\n');
    case 'orderedList': {
      const start = Number(node.attrs?.['start'] ?? 1);
      return (node.content ?? [])
        .map((item, index) => indent(serializeItem(item), `${start + index}. `))
        .join('\n');
    }
    case 'table':
      return serializeTable(node);
    case 'codeBlock': {
      const text = (node.content ?? [])
        .map((child) => child.text ?? '')
        .join('');
      const longest = Math.max(
        2,
        ...(text.match(/`{3,}/g) ?? []).map((run) => run.length),
      );
      const fence = '`'.repeat(longest + 1);
      const language = node.attrs?.['language'] ?? '';
      return `${fence}${language}\n${text}\n${fence}`;
    }
    case 'horizontalRule':
      return '---';
    case LAYOUT_BLOCK:
    case MARKDOWN_BLOCK:
      return String(node.attrs?.['source'] ?? '');
    default:
      return '';
  }
}

/**
 * The Markdown of an editor document. With `sources`, a top-level block that
 * reads as it did when the document was opened is written as it was.
 */
export function docToMarkdown(
  doc: JSONContent,
  sources?: Map<string, string>,
): string {
  return (doc.content ?? [])
    .map(serializeBlock)
    .filter(Boolean)
    .map((written) => sources?.get(written) ?? written)
    .join('\n\n');
}

/**
 * Reads a body for the editor and writes the edited document back; an
 * unchanged document gives back the body as it was.
 */
export function createDeltosCodec(body: string) {
  const { doc, sources } = markdownToDoc(body);
  const opened = docToMarkdown(doc);
  return {
    doc,
    toMarkdown(edited: JSONContent): string {
      const written = docToMarkdown(edited);
      return written === opened ? body : docToMarkdown(edited, sources);
    },
  };
}
