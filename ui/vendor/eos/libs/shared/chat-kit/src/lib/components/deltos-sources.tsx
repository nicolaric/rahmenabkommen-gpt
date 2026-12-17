import { useTranslation } from 'react-i18next';
import { webCitationHost } from './citations';

/** One source a deltos version cites, as listed under "Quellen". */
export type DeltosSourceItem = {
  ref: string;
  label: string;
  /** Only https links: they open in a new tab. */
  url: string | null;
};

function sourceUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim()
    ? value.replace(/\s+/g, ' ').trim()
    : null;
}

/** A version's citations as a list, in the order of their markers. */
export function deltosSources(
  citations: readonly Record<string, unknown>[],
): DeltosSourceItem[] {
  const seen = new Set<string>();
  const items: DeltosSourceItem[] = [];
  for (const citation of citations) {
    const ref = text(citation?.['display_ref']);
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    const url = sourceUrl(citation['source_url']);
    const host = webCitationHost(citation);
    const title =
      text(citation['title']) ??
      text(citation['document_name']) ??
      text(citation['file_name']) ??
      text(citation['source']);
    items.push({
      ref,
      label:
        [title, host && host !== title ? host : null]
          .filter(Boolean)
          .join(' · ') || ref,
      url,
    });
  }
  return items.sort((a, b) => refNumber(a.ref) - refNumber(b.ref));
}

function refNumber(ref: string): number {
  const match = /(\d+)/.exec(ref);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

/** The sources as a numbered list; links open in a new tab. */
export function DeltosSourceList({
  citations,
  className,
}: {
  citations: readonly Record<string, unknown>[];
  className?: string;
}) {
  const { t } = useTranslation('chatKit');
  const items = deltosSources(citations);
  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">{t('deltos.noSources')}</p>
    );
  }
  return (
    <ol className={className ?? 'm-0 flex list-none flex-col gap-1 p-0'}>
      {items.map((item) => (
        <li key={item.ref} className="flex min-w-0 gap-2 text-sm">
          <span className="shrink-0 tabular-nums text-muted-foreground">
            {item.ref.replace(/^\[|\]$/g, '')}
          </span>
          {item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 break-words underline-offset-4 hover:underline"
            >
              {item.label}
            </a>
          ) : (
            <span className="min-w-0 break-words">{item.label}</span>
          )}
        </li>
      ))}
    </ol>
  );
}
