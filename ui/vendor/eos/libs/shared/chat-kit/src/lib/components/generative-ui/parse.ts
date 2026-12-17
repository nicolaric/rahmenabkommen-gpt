import { chartFallbackMarkdown } from './chart-data';
import { checklistToMarkdown, parseChecklist } from './checklist-data';
import { mapFallbackMarkdown } from './map-data';

/**
 * Tolerant parser for the layout tags an assistant may mix into Markdown.
 *
 * Only whitelisted tag names are ever treated as markup. A UI block must start
 * with one of them at the beginning of a line (outside code fences) and runs to
 * its matching close tag, or to the end of the input while it is still
 * streaming. Everything else is Markdown and is left untouched.
 */

export const UI_TAGS = [
  'box',
  'row',
  'text',
  'icon',
  'divider',
  'badge',
  'grid',
  'stat',
  'meter',
  'swatch',
  'chart',
  'map',
  'email',
  'checklist',
  'resource',
  'image',
  'app',
  // Only meaningful inside an `<app>`.
  'state',
  'script',
  'slider',
  'choice',
  'toggle',
  'if',
  'each',
  'button',
] as const;

export type UiTag = (typeof UI_TAGS)[number];

/** Tags that only work inside an `<app>`; they never start a block. */
export const APP_ONLY_TAGS: ReadonlySet<UiTag> = new Set<UiTag>([
  'state',
  'script',
  'slider',
  'choice',
  'toggle',
  'if',
  'each',
  'button',
]);

/** Tags that may open a UI block at the start of a line. */
export const BLOCK_START_TAGS: readonly UiTag[] = UI_TAGS.filter(
  (tag) => !APP_ONLY_TAGS.has(tag),
);

/** Tags that never have children, with or without a trailing `/>`. */
const VOID_TAGS: ReadonlySet<string> = new Set([
  'icon',
  'image',
  'divider',
  'stat',
  'meter',
  'swatch',
  'state',
  'slider',
  'choice',
  'toggle',
]);
const UI_TAG_SET: ReadonlySet<string> = new Set(UI_TAGS);
// Content of these tags is data (chart or map JSON, an email body, task or
// detail lines, an app's script), kept verbatim and never scanned for tags.
const RAW_TAGS: ReadonlySet<string> = new Set([
  'chart',
  'map',
  'email',
  'checklist',
  'resource',
  'script',
]);

/** Where the close tag of a raw element starts and ends, if it has arrived. */
function findRawClose(
  source: string,
  name: string,
  from: number,
): { start: number; end: number } | null {
  const pattern = new RegExp(`</${name}\\s*>`, 'gi');
  pattern.lastIndex = from;
  const match = pattern.exec(source);
  return match ? { start: match.index, end: pattern.lastIndex } : null;
}

export type UiPropValue = string | number | boolean;

export type UiElementNode = {
  type: 'element';
  tag: UiTag;
  props: Record<string, UiPropValue>;
  /**
   * `{…}` props that are not plain literals, as source code. Only an `<app>`
   * evaluates them; everywhere else they are ignored.
   */
  exprs?: Record<string, string>;
  children: UiNode[];
  /** Set on a raw element whose close tag has not streamed in yet. */
  open?: boolean;
};

export type UiTextNode = { type: 'text'; text: string };

export type UiNode = UiElementNode | UiTextNode;

export type ContentSegment =
  | { type: 'markdown'; text: string }
  | { type: 'ui'; source: string; closed: boolean };

const FENCE_PATTERN = /^\s*(`{3,}|~{3,})/;
const BLOCK_START_PATTERN = new RegExp(
  `^<(${BLOCK_START_TAGS.join('|')})(?=[\\s/>]|$)`,
);
const TAG_NAME_PATTERN = /<(\/?)([A-Za-z][\w-]*)(?=[\s/>])/y;
const ATTRIBUTE_NAME_PATTERN = /[A-Za-z][\w-]*/y;

/**
 * Offset just past the `}` that closes the `{` at `start`, or -1 while it is
 * still open. Braces inside strings and template literals do not count.
 */
export function matchBrace(source: string, start: number): number {
  const stack: string[] = ['{'];
  let index = start + 1;
  while (index < source.length) {
    const char = source[index];
    if (stack[stack.length - 1] === '`') {
      if (char === '\\') index += 2;
      else if (char === '`') {
        stack.pop();
        index += 1;
      } else if (char === '$' && source[index + 1] === '{') {
        stack.push('{');
        index += 2;
      } else index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < source.length && source[end] !== char) {
        end += source[end] === '\\' ? 2 : 1;
      }
      if (end >= source.length) return -1;
      index = end + 1;
      continue;
    }
    if (char === '`') stack.push('`');
    else if (char === '{') stack.push('{');
    else if (char === '}') {
      stack.pop();
      if (stack.length === 0) return index + 1;
    }
    index += 1;
  }
  return -1;
}

type TagToken = {
  closing: boolean;
  name: string;
  rawProps: string;
  selfClosing: boolean;
  end: number;
};

/**
 * Reads a tag-shaped token at `start`, whitelisted or not; unknown ones are
 * dropped while their text content is kept. Quoted and `{…}` attribute values
 * may contain `<` and `>`; elsewhere a `<` means this was not a tag (as in
 * `a < b`). Returns null when there is no tag at `start`, and 'incomplete'
 * when the input ends inside one, as it does while a tag is streaming in.
 */
function readTag(
  source: string,
  start: number,
): TagToken | 'incomplete' | null {
  TAG_NAME_PATTERN.lastIndex = start;
  const match = TAG_NAME_PATTERN.exec(source);
  if (!match) {
    return /^<\/?(?:[A-Za-z][\w-]*)?$/.test(source.slice(start))
      ? 'incomplete'
      : null;
  }
  const propsStart = TAG_NAME_PATTERN.lastIndex;
  let index = propsStart;
  while (index < source.length) {
    const char = source[index];
    if (char === '>') {
      const raw = source.slice(propsStart, index).trimEnd();
      const selfClosing = raw.endsWith('/');
      return {
        closing: match[1] === '/',
        name: match[2].toLowerCase(),
        rawProps: selfClosing ? raw.slice(0, -1) : raw,
        selfClosing,
        end: index + 1,
      };
    }
    if (char === '<') return null;
    if (char === '=') {
      let value = index + 1;
      while (source[value] === ' ' || source[value] === '\t') value += 1;
      const quote = source[value];
      if (quote === '"' || quote === "'") {
        const close = source.indexOf(quote, value + 1);
        if (close === -1) return 'incomplete';
        index = close + 1;
        continue;
      }
      if (quote === '{') {
        const close = matchBrace(source, value);
        if (close === -1) return 'incomplete';
        index = close;
        continue;
      }
    }
    index += 1;
  }
  return 'incomplete';
}

/** App-only tags are plain unknown tags outside an `<app>`. */
function isActiveTag(name: string, inApp: boolean): boolean {
  return UI_TAG_SET.has(name) && (inApp || !APP_ONLY_TAGS.has(name as UiTag));
}

/** Where the next tag starts, skipping `{…}` expressions in an app's text. */
function nextTagStart(source: string, from: number, inApp: boolean): number {
  let index = from;
  while (index < source.length) {
    const tag = source.indexOf('<', index);
    if (!inApp) return tag;
    const brace = source.indexOf('{', index);
    if (tag === -1 || brace === -1 || tag < brace) return tag;
    const close = matchBrace(source, brace);
    index = close === -1 ? brace + 1 : close;
  }
  return -1;
}

/**
 * Cuts content into Markdown regions and UI blocks, in order. Content without
 * UI blocks comes back as a single Markdown segment, unchanged.
 */
export function splitUiBlocks(source: string): ContentSegment[] {
  if (!source || !source.includes('<')) {
    return [{ type: 'markdown', text: source }];
  }

  const segments: ContentSegment[] = [];
  let markdownStart = 0;
  let offset = 0;
  let fence: string | null = null;

  while (offset < source.length) {
    const lineEnd = source.indexOf('\n', offset);
    const nextLine = lineEnd === -1 ? source.length : lineEnd + 1;
    const line = source.slice(offset, nextLine);
    const fenceMatch = line.match(FENCE_PATTERN);

    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence[0] &&
        fenceMatch[1].length >= fence.length
      ) {
        fence = null;
      }
      offset = nextLine;
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      offset = nextLine;
      continue;
    }

    if (BLOCK_START_PATTERN.test(line)) {
      const end = findBlockEnd(source, offset);
      if (offset > markdownStart) {
        segments.push({
          type: 'markdown',
          text: source.slice(markdownStart, offset),
        });
      }
      segments.push({
        type: 'ui',
        source: source.slice(offset, end ?? source.length),
        closed: end !== null,
      });
      if (end === null) return segments;
      offset = end;
      markdownStart = end;
      continue;
    }

    offset = nextLine;
  }

  if (markdownStart < source.length || segments.length === 0) {
    segments.push({ type: 'markdown', text: source.slice(markdownStart) });
  }
  return segments;
}

/**
 * Offset just past the close tag that balances the block starting at `start`,
 * or null while the block is still open. Only whitelisted tags count towards
 * the depth; mismatched close tags are ignored.
 */
function findBlockEnd(source: string, start: number): number | null {
  const stack: string[] = [];
  let index = start;
  while (index < source.length) {
    const next = nextTagStart(source, index, stack.includes('app'));
    if (next === -1) return null;
    const tag = readTag(source, next);
    if (tag === 'incomplete') return null;
    if (!tag) {
      index = next + 1;
      continue;
    }
    index = tag.end;
    const { closing, name, selfClosing } = tag;
    if (!isActiveTag(name, stack.includes('app'))) continue;

    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at === -1) continue;
      stack.length = at;
    } else if (!selfClosing && RAW_TAGS.has(name)) {
      const close = findRawClose(source, name, index);
      if (!close) return null;
      index = close.end;
    } else if (!selfClosing && !VOID_TAGS.has(name)) {
      stack.push(name);
    }
    if (stack.length === 0) return index;
  }
  return null;
}

function parseProps(raw: string): {
  props: Record<string, UiPropValue>;
  exprs: Record<string, string>;
} {
  const props: Record<string, UiPropValue> = {};
  const exprs: Record<string, string> = {};
  let index = 0;
  while (index < raw.length) {
    ATTRIBUTE_NAME_PATTERN.lastIndex = index;
    const name = ATTRIBUTE_NAME_PATTERN.exec(raw);
    if (!name) {
      index += 1;
      continue;
    }
    const key = name[0];
    index = ATTRIBUTE_NAME_PATTERN.lastIndex;
    const assignment = /^\s*=\s*/.exec(raw.slice(index));
    const valueStart = index + (assignment ? assignment[0].length : 0);
    const quote = raw[valueStart];
    if (assignment && (quote === '"' || quote === "'")) {
      const close = raw.indexOf(quote, valueStart + 1);
      const end = close === -1 ? raw.length : close;
      props[key] = raw.slice(valueStart + 1, end);
      index = end + 1;
    } else if (assignment && quote === '{') {
      const close = matchBrace(raw, valueStart);
      const end = close === -1 ? raw.length : close;
      const code = raw
        .slice(valueStart + 1, close === -1 ? end : end - 1)
        .trim();
      if (code === 'true' || code === 'false') props[key] = code === 'true';
      else if (/^-?\d+(?:\.\d+)?$/.test(code)) props[key] = Number(code);
      // Anything else is an expression, which only an app evaluates.
      else if (code) exprs[key] = code;
      index = end;
    } else {
      props[key] = true;
    }
  }
  return { props, exprs };
}

/**
 * Parses one UI block into a node tree. Open elements are closed at the end of
 * the input, and a trailing tag that has not finished streaming is dropped.
 */
export function parseUiBlock(source: string): UiNode[] {
  const input = source;
  const root: UiElementNode = {
    type: 'element',
    tag: 'box',
    props: {},
    children: [],
  };
  const stack: UiElementNode[] = [root];
  let textStart = 0;
  let index = 0;

  const flushText = (end: number) => {
    const text = input.slice(textStart, end);
    if (text.trim()) {
      stack[stack.length - 1].children.push({
        type: 'text',
        text: text.trim(),
      });
    }
  };

  while (index < input.length) {
    const inApp = stack.some((element) => element.tag === 'app');
    const next = nextTagStart(input, index, inApp);
    if (next === -1) break;
    const tag = readTag(input, next);
    if (tag === 'incomplete') {
      // A tag that has not finished streaming is dropped.
      flushText(next);
      textStart = input.length;
      break;
    }
    if (!tag) {
      index = next + 1;
      continue;
    }

    flushText(next);
    index = tag.end;
    textStart = index;

    const { closing, name, rawProps, selfClosing } = tag;
    if (!isActiveTag(name, inApp)) continue;

    if (closing) {
      for (let at = stack.length - 1; at > 0; at -= 1) {
        if (stack[at].tag === name) {
          stack.length = at;
          break;
        }
      }
      continue;
    }

    const { props, exprs } = parseProps(rawProps);
    const element: UiElementNode = {
      type: 'element',
      tag: name as UiTag,
      props,
      ...(Object.keys(exprs).length > 0 ? { exprs } : {}),
      children: [],
    };
    stack[stack.length - 1].children.push(element);
    if (!selfClosing && RAW_TAGS.has(name)) {
      const close = findRawClose(input, name, index);
      // While the content streams, its close tag may be half there.
      const raw = close
        ? input.slice(index, close.start)
        : input.slice(index).replace(/<\/?[A-Za-z]*$/, '');
      if (raw.trim()) element.children.push({ type: 'text', text: raw.trim() });
      if (!close) element.open = true;
      index = close ? close.end : input.length;
      textStart = index;
    } else if (!selfClosing && !VOID_TAGS.has(name)) {
      stack.push(element);
    }
  }

  flushText(input.length);
  return root.children;
}

/** The text of a node tree, in reading order, joined by spaces. */
export function nodeText(nodes: UiNode[]): string {
  return nodes
    .map((node) => (node.type === 'text' ? node.text : nodeText(node.children)))
    .filter(Boolean)
    .join(' ');
}

/**
 * Like `nodeText`, but a single-line semibold `<text>` keeps its weight as
 * Markdown bold, so titles stay recognisable without the layout.
 */
function nodeMarkdown(nodes: UiNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') return node.text;
      const text = nodeMarkdown(node.children);
      const bold =
        node.tag === 'text' &&
        node.props['weight'] === 'semibold' &&
        text &&
        !text.includes('\n') &&
        !text.includes('**');
      return bold ? `**${text}**` : text;
    })
    .filter(Boolean)
    .join(' ');
}

function nodeToFallback(node: UiNode): string[] {
  if (node.type === 'text') return [node.text];
  switch (node.tag) {
    case 'icon':
      return [];
    case 'image': {
      // The picture itself cannot be shown as text; its caption can.
      const { caption } = node.props;
      return typeof caption === 'string' && caption ? [caption] : [];
    }
    case 'divider':
      return ['---'];
    case 'chart':
      return [chartFallbackMarkdown(node.props, nodeText(node.children))];
    case 'map':
      return [mapFallbackMarkdown(node.props, nodeText(node.children))];
    case 'checklist': {
      const { title } = node.props;
      return [
        checklistToMarkdown(
          title === undefined || title === '' ? null : String(title),
          parseChecklist(nodeText(node.children)),
        ),
      ];
    }
    case 'resource': {
      const { title, href, action } = node.props;
      const lines = nodeText(node.children)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const link =
        typeof href === 'string' && href
          ? `[${action === undefined || action === '' ? href : action}](${href})`
          : null;
      return [
        [title === undefined || title === '' ? null : `**${title}**`, ...lines]
          .filter(Boolean)
          .join('\n'),
        ...(link ? [link] : []),
      ].filter(Boolean);
    }
    case 'email': {
      const { subject } = node.props;
      const body = nodeText(node.children);
      return subject === undefined || subject === ''
        ? [body]
        : [`**${subject}**`, body];
    }
    case 'stat': {
      const { label, value, hint } = node.props;
      if (value === undefined || value === '') {
        return label === undefined ? [] : [String(label)];
      }
      const line = `${label === undefined ? '' : `**${label}:** `}${value}`;
      return [hint === undefined ? line : `${line} (${hint})`];
    }
    case 'swatch': {
      const { name, color, hint } = node.props;
      const parts = [
        name === undefined || name === '' ? '' : `**${name}**`,
        color === undefined ? '' : String(color),
      ].filter(Boolean);
      if (!parts.length) return [];
      const line = parts.join(' ');
      return [hint === undefined || hint === '' ? line : `${line}: ${hint}`];
    }
    case 'meter': {
      const { label, value, display, hint } = node.props;
      const shown = display === undefined || display === '' ? value : display;
      if (shown === undefined || shown === '') {
        return label === undefined ? [] : [String(label)];
      }
      const line = `${label === undefined ? '' : `**${label}:** `}${shown}`;
      return [hint === undefined ? line : `${line} (${hint})`];
    }
    case 'row':
    case 'text':
    case 'badge': {
      const text = nodeMarkdown([node]);
      return text ? [text] : [];
    }
    case 'box':
    case 'grid':
      return node.children.flatMap(nodeToFallback);
    case 'app': {
      // Without a runtime nothing can be computed: name the calculator and
      // the values a reader can set in it.
      const { title } = node.props;
      const inputs = collectInputLabels(node.children);
      return [
        title === undefined || title === '' ? null : `**${title}**`,
        inputs.length > 0
          ? inputs.map((label) => `- ${label}`).join('\n')
          : null,
      ].filter((part): part is string => Boolean(part));
    }
    case 'state':
    case 'script':
    case 'slider':
    case 'choice':
    case 'toggle':
    case 'if':
    case 'each':
    case 'button':
      return [];
  }
}

function collectInputLabels(nodes: UiNode[]): string[] {
  return nodes.flatMap((node) => {
    if (node.type === 'text') return [];
    if (
      node.tag === 'slider' ||
      node.tag === 'choice' ||
      node.tag === 'toggle'
    ) {
      const { label } = node.props;
      return typeof label === 'string' && label ? [label] : [];
    }
    return collectInputLabels(node.children);
  });
}

/**
 * Markdown-only version of a message: tags are removed, their text is kept as
 * paragraphs, and dividers become horizontal rules.
 */
export function toFallbackMarkdown(content: string): string {
  const segments = splitUiBlocks(content);
  if (segments.every((segment) => segment.type === 'markdown')) {
    return content;
  }
  return segments
    .map((segment) =>
      segment.type === 'markdown'
        ? segment.text
        : `\n${parseUiBlock(segment.source).flatMap(nodeToFallback).join('\n\n')}\n\n`,
    )
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
