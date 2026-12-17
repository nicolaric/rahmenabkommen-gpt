import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ViewerHeader } from './viewer-header';

export const MAX_TEXT_PREVIEW_BYTES = 1024 * 1024;

/** Bound both the downloaded content and the Markdown rendering workload. */
export async function readTextPreview(response: Response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (!response.body) throw new Error('Missing response body');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  let truncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = MAX_TEXT_PREVIEW_BYTES - bytes;
      text += decoder.decode(value.subarray(0, remaining), { stream: true });
      bytes += value.byteLength;
      if (bytes >= MAX_TEXT_PREVIEW_BYTES) {
        truncated = true;
        await reader.cancel();
        break;
      }
    }
    text += decoder.decode();
    return { text, truncated };
  } finally {
    reader.releaseLock();
  }
}

const copy = {
  en: {
    loading: 'Loading preview…',
    error: 'Unable to load the preview. You can download the file instead.',
    truncated:
      'Preview limited to the first 1 MiB. Download the file to read it all.',
  },
  de: {
    loading: 'Vorschau wird geladen…',
    error:
      'Vorschau konnte nicht geladen werden. Du kannst die Datei herunterladen.',
    truncated:
      'Vorschau auf die ersten 1 MiB begrenzt. Lade die Datei herunter, um alles zu lesen.',
  },
  fr: {
    loading: 'Chargement de l’aperçu…',
    error:
      'Impossible de charger l’aperçu. Vous pouvez télécharger le fichier.',
    truncated:
      'Aperçu limité au premier Mio. Téléchargez le fichier pour tout lire.',
  },
};

export default function TextViewer({
  fileUrl,
  fileName,
  onClose,
  markdown = false,
}: {
  fileUrl: string;
  fileName: string;
  onClose: () => void;
  markdown?: boolean;
}) {
  const { i18n } = useTranslation();
  const t =
    copy[i18n.resolvedLanguage?.split('-')[0] as keyof typeof copy] ?? copy.en;
  const [content, setContent] = useState<{
    text: string;
    truncated: boolean;
  }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setContent(undefined);
    setFailed(false);
    void fetch(fileUrl, { signal: controller.signal })
      .then(readTextPreview)
      .then((result) => {
        if (!controller.signal.aborted) setContent(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [fileUrl]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={fileName}
      className="fixed inset-0 z-[100] flex h-dvh flex-col bg-background text-foreground"
      onClick={(event) => event.stopPropagation()}
    >
      <ViewerHeader fileUrl={fileUrl} fileName={fileName} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-auto p-6">
        {failed ? (
          <p role="alert">{t.error}</p>
        ) : !content ? (
          <p role="status">{t.loading}</p>
        ) : (
          <>
            {content.truncated && (
              <p role="status" className="mb-4 text-muted-foreground">
                {t.truncated}
              </p>
            )}
            {markdown ? (
              <article className="prose max-w-none break-words dark:prose-invert">
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  skipHtml
                  components={{
                    a: ({ children, href }) => (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {children}
                      </a>
                    ),
                    img: ({ alt }) => <span>{alt}</span>,
                  }}
                >
                  {content.text}
                </Markdown>
              </article>
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-sm">
                {content.text}
              </pre>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
