/**
 * Small changes to a layout block's source text, for the block forms. Only
 * the attributes and lines a form shows are rewritten; everything else in
 * the block stays as the agent wrote it.
 */
import { parseChecklist } from '../generative-ui/checklist-data';

/** A tag with its attributes; quoted and `{…}` values may hold `>`. */
const tagPattern = (name: string) =>
  new RegExp(`<${name}\\b(?:[^>"'{]|"[^"]*"|'[^']*'|\\{[^}]*\\})*?\\/?>`, 'g');

/** The name of the tag a block starts with (`map`, `grid` …). */
export function blockTag(source: string): string {
  return source.match(/^\s*<([A-Za-z][\w-]*)/)?.[1]?.toLowerCase() ?? '';
}

/** An attribute's value in a tag, if it is a plain quoted or `{…}` value. */
export function readAttribute(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{([^}]*)\\})`),
  );
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3]?.trim() ?? null;
}

function quote(value: string): string {
  const plain = value.replace(/\s+/g, ' ').trim();
  if (!plain.includes('"')) return `"${plain}"`;
  if (!plain.includes("'")) return `'${plain}'`;
  return `"${plain.replace(/"/g, '”')}"`;
}

/** The tag with `name` set to `value`; an empty value removes it. */
export function writeAttribute(
  tag: string,
  name: string,
  value: string,
): string {
  const existing = new RegExp(
    `\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|\\{[^}]*\\})`,
  );
  if (!value.trim()) return tag.replace(existing, '');
  if (existing.test(tag)) {
    return tag.replace(existing, ` ${name}=${quote(value)}`);
  }
  return tag.replace(/\s*(\/?>)$/, (_all, end: string) =>
    end === '/>' ? ` ${name}=${quote(value)} />` : ` ${name}=${quote(value)}>`,
  );
}

/** What a block is called in its menu and in "Im Chat ändern". */
export function blockTitle(source: string): string {
  const open = source.match(/^\s*<[^\n]*/)?.[0] ?? '';
  for (const name of ['title', 'caption', 'label', 'subject', 'name']) {
    const value = readAttribute(open, name);
    if (value) return value;
  }
  const firstLabel = readAttribute(
    source.match(tagPattern('stat'))?.[0] ?? '',
    'label',
  );
  return firstLabel ?? open.slice(0, 120);
}

export type StatFields = { label: string; value: string; hint: string };

/** The `<stat>` tags of a block, unless it is an app (values are code). */
export function readStats(source: string): StatFields[] {
  if (blockTag(source) === 'app') return [];
  return (source.match(tagPattern('stat')) ?? []).map((tag) => ({
    label: readAttribute(tag, 'label') ?? '',
    value: readAttribute(tag, 'value') ?? '',
    hint: readAttribute(tag, 'hint') ?? '',
  }));
}

/** The block with its `<stat>` tags' label, value and hint replaced. */
export function writeStats(source: string, stats: StatFields[]): string {
  let index = 0;
  return source.replace(tagPattern('stat'), (tag) => {
    const fields = stats[index];
    index += 1;
    if (!fields) return tag;
    let next = writeAttribute(tag, 'label', fields.label);
    next = writeAttribute(next, 'value', fields.value);
    return writeAttribute(next, 'hint', fields.hint);
  });
}

export type ChecklistField = {
  text: string;
  checked: boolean;
  /** The group line the item stands under, if the list has groups. */
  group: string | null;
};

export type ChecklistFields = { title: string; items: ChecklistField[] };

function checklistParts(source: string) {
  const open = source.match(tagPattern('checklist'))?.[0];
  if (!open || blockTag(source) !== 'checklist') return null;
  const start = source.indexOf(open) + open.length;
  const close = source.search(/<\/checklist\s*>/i);
  const end = close === -1 ? source.length : close;
  return { open, inner: source.slice(start, end), tail: source.slice(end) };
}

/** A `<checklist>` block's title and items, or null for other blocks. */
export function readChecklist(source: string): ChecklistFields | null {
  const parts = checklistParts(source);
  if (!parts) return null;
  return {
    title: readAttribute(parts.open, 'title') ?? '',
    items: parseChecklist(parts.inner).flatMap((group) =>
      group.items.map((item) => ({ ...item, group: group.title })),
    ),
  };
}

/** The `<checklist>` block with a new title and items. */
export function writeChecklist(
  source: string,
  fields: ChecklistFields,
): string {
  const parts = checklistParts(source);
  if (!parts) return source;
  const lines: string[] = [];
  let group: string | null = null;
  for (const item of fields.items) {
    const text = item.text.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (item.group && item.group !== group) lines.push(item.group);
    group = item.group;
    lines.push(`- [${item.checked ? 'x' : ' '}] ${text}`);
  }
  const open = writeAttribute(parts.open, 'title', fields.title);
  return `${open}\n${lines.map((line) => `${line}\n`).join('')}${parts.tail}`;
}
