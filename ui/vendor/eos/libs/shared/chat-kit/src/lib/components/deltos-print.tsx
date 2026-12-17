import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BlockLabelsProvider } from './block-labels';
import { CitationViewerProvider } from './citation-viewer';
import { DeltosSourceList } from './deltos-sources';
import { PrintContext, type PrintMode } from './generative-ui/print-context';
import { MessageContent } from './message-content';
import { useMarkdownComponents } from './use-markdown-components';

/**
 * What the document renderer prints for a deltos version: everything inline,
 * because its browser loads nothing from the network (openspec yeos-deltos,
 * D8). Pictures are data URLs the generation worker fetched and re-encoded.
 */
export type DeltosPrintPayload = {
  title: string;
  version: number;
  body: string;
  citations: Record<string, unknown>[];
  /** Cited pictures by display ref (`[Doc 3]`), as data URLs. */
  images: Record<string, string>;
  /** Static map pictures by `mapPictureKey(raw)`, as data URLs. */
  maps: Record<string, string>;
  locale?: string;
};

const NO_FILES = {};

/** A version laid out for A4: the page as in the panel, sources at the end. */
export function DeltosPrintDocument({
  payload,
}: {
  payload: DeltosPrintPayload;
}) {
  const { t } = useTranslation('chatKit');
  const print = useMemo<PrintMode>(
    () => ({ mapPicture: (key) => payload.maps[key] ?? null }),
    [payload.maps],
  );
  const imageUrl = useCallback(
    (displayRef: string) => payload.images[displayRef] ?? null,
    [payload.images],
  );
  return (
    <CitationViewerProvider>
      {/* Block texts (checklist progress…) in the print's language. */}
      <BlockLabelsProvider>
        <PrintContext.Provider value={print}>
          <PrintBody payload={payload} imageUrl={imageUrl} />
          {payload.citations.length > 0 ? (
            <section className="mt-12 break-inside-avoid-page border-t pt-6">
              <h2 className="mb-3 text-lg font-semibold">
                {t('deltos.sources')}
              </h2>
              <DeltosSourceList citations={payload.citations} />
            </section>
          ) : null}
        </PrintContext.Provider>
      </BlockLabelsProvider>
    </CitationViewerProvider>
  );
}

function PrintBody({
  payload,
  imageUrl,
}: {
  payload: DeltosPrintPayload;
  imageUrl: (displayRef: string) => string | null;
}) {
  const getComponents = useMarkdownComponents({ files: NO_FILES });
  return (
    <article className="prose prose-zinc w-full max-w-none text-[0.95rem] leading-relaxed prose-headings:font-semibold prose-headings:tracking-tight prose-h1:mb-6 prose-h1:mt-0 prose-h1:text-3xl prose-h1:font-bold prose-h2:mb-3 prose-h2:mt-10 prose-h2:text-xl prose-h3:mt-6 prose-h3:text-lg">
      <MessageContent
        content={payload.body}
        citations={payload.citations}
        components={getComponents(payload.citations)}
        citationContextVersion={NO_FILES}
        webImageUrl={imageUrl}
        documentImageUrl={imageUrl}
      />
    </article>
  );
}
