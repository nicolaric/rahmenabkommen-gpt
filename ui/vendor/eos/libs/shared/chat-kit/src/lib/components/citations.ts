import type { CitedFileMetadata } from '@yeos/data-access/api';

/** What a citation or source says about where it comes from. */
export type CitedSource = {
  file_id?: string | null;
  source?: string | null;
  source_url?: string | null;
  source_provider?: string | null;
  url?: string | null;
  document_name?: string | null;
  file_name?: string | null;
  filename?: string | null;
  file_type?: string | null;
  fileType?: string | null;
  snippet?: string | null;
  page_numbers?: number[];
};

const FILE_EXTENSION =
  /\.(?:pdf|docx?|dotx|xlsx?|xlsm|csv|ods|pptx?|odt|odp|rtf|txt|md|msg|eml|html?|json|xml)$/i;
export const SPREADSHEET_EXTENSION = /\.(?:xlsx?|xlsm|csv|ods)$/i;
const PDF_EXTENSION = /\.pdf$/i;
const MICROSOFT_365_PROVIDER = 'microsoft365';
const VIDEO_EXTENSION = /\.(?:mp4|webm|mov|avi|mkv|ogv)$/i;
const WORD_EXTENSION = /\.(?:docx|dotx)$/i;
const WORD_FILE_TYPES = new Set([
  'docx',
  'dotx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
]);

function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** The domain a web citation (a URL, no file) is named by. */
export function webCitationHost(citation: {
  file_id?: unknown;
  source_url?: unknown;
}): string | null {
  if (citation.file_id) return null;
  const url = httpUrl(citation.source_url);
  return url ? new URL(url).hostname.replace(/^www\./, '') : null;
}

export type CitationViewer = {
  kind: 'pdf' | 'video' | 'docx' | 'image';
  fileUrl: string;
  fileName: string;
  snippet?: string;
  pages: number[];
};

export type CitationOpenAction =
  | { type: 'link'; href: string; download?: string }
  | { type: 'viewer'; viewer: CitationViewer };

/**
 * How a cited source opens: PDFs, videos and Word documents in the in-app
 * viewers, web pages (and imported websites) in a new tab, any other file as
 * a download. Null when there is nothing to open.
 */
export function citationOpenAction(
  citation: CitedSource,
  file: CitedFileMetadata | undefined,
  fileUrl: (fileId: string) => string,
): CitationOpenAction | null {
  const webHost = webCitationHost(citation);
  if (webHost && typeof citation.source_url === 'string') {
    return { type: 'link', href: citation.source_url };
  }

  const type = String(
    file?.fileType ?? citation.file_type ?? citation.fileType ?? '',
  ).toLowerCase();
  const provider = String(
    file?.source_provider ?? citation.source_provider ?? '',
  ).toLowerCase();
  const website =
    httpUrl(file?.source_url) ??
    httpUrl(citation.source_url) ??
    httpUrl(citation.url) ??
    httpUrl(citation.source);
  const sharepoint = httpUrl(file?.source_url) ?? httpUrl(citation.source_url);
  const name =
    file?.name ??
    citation.document_name ??
    citation.file_name ??
    citation.filename ??
    '';
  const is = (types: (type: string) => boolean, extension: RegExp) =>
    types(type) || extension.test(name) || extension.test(`.${type}`);
  const isPdf = is((type) => type === 'application/pdf', PDF_EXTENSION);
  const isVideo = is(
    (type) => type === 'video' || type.startsWith('video/'),
    VIDEO_EXTENSION,
  );
  const isWord = is((type) => WORD_FILE_TYPES.has(type), WORD_EXTENSION);
  const syncedMicrosoft = provider === MICROSOFT_365_PROVIDER;

  // Open synced PDFs in Yeos so citations can highlight the indexed passage.
  // Other Microsoft 365 formats continue opening at their source.
  if (syncedMicrosoft && (!citation.file_id || !isPdf)) {
    if (sharepoint) return { type: 'link', href: sharepoint };
    if (!citation.file_id) return null;
  }

  // An imported website, or a page whose source is its address.
  const isWebsite =
    !syncedMicrosoft &&
    (type === 'website' ||
      provider === 'website' ||
      (website !== null && httpUrl(citation.source) === website));
  if (isWebsite && website) return { type: 'link', href: website };
  if (typeof citation.file_id !== 'string' || !citation.file_id) return null;

  const url = fileUrl(citation.file_id);
  const viewer = {
    fileUrl: url,
    fileName: name,
    snippet: citation.snippet ?? undefined,
    pages: Array.isArray(citation.page_numbers)
      ? citation.page_numbers.filter(Boolean)
      : [],
  };
  if (isPdf) {
    return { type: 'viewer', viewer: { kind: 'pdf', ...viewer } };
  }
  if (isVideo) {
    return { type: 'viewer', viewer: { kind: 'video', ...viewer } };
  }
  if (isWord) {
    return { type: 'viewer', viewer: { kind: 'docx', ...viewer } };
  }
  return { type: 'link', href: url, download: name };
}

/**
 * A readable name for a source chip: no file extension, underscores as
 * spaces. `Projekthandbuch_v3_final.pdf` → `Projekthandbuch v3 final`. The chip
 * truncates long names visually; the full name stays in the hover card.
 */
export function shortSourceName(title: string): string {
  const name = title
    .replace(FILE_EXTENSION, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return name || title;
}

/** `Bericht.final.pdf` → `PDF`; names without a known extension give null. */
export function fileTypeLabel(title: string): string | null {
  const match = title.match(FILE_EXTENSION);
  return match ? match[0].slice(1).toUpperCase() : null;
}

/** `[3, 4, 5, 8]` → `3–5, 8`. */
export function formatPageRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let start = 0; start < sorted.length; ) {
    let end = start;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) {
      end += 1;
    }
    ranges.push(
      end > start ? `${sorted[start]}–${sorted[end]}` : String(sorted[start]),
    );
    start = end + 1;
  }
  return ranges.join(', ');
}

/**
 * A retrieved chunk reads as prose in the hover card: markdown heading,
 * quote and list markers, emphasis and runs of whitespace are dropped.
 */
export function cleanSnippet(snippet: string): string {
  return snippet
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits the text before a chip into what precedes the claim, the claim (the
 * last sentence, which the chip supports) and the whitespace after it.
 */
export function splitClaim(text: string): [string, string, string] {
  const match = text.match(/^([\s\S]*[.!?:]\s+)?(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return [text, '', ''];
  const [, before = '', lead, claim, trail] = match;
  return [before + lead, claim, trail];
}
