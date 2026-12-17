import { apiFetchBlob } from '@yeos/data-access/api';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@yeos/shared/ui';
import { Download, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface ConversationGeneratedImageProps {
  /** Authenticated download URL of the picture. */
  src: string;
  filename: string;
}

const iconButton =
  'inline-flex size-9 items-center justify-center rounded-md bg-black/60 text-white backdrop-blur transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/**
 * A picture an answer created. The download endpoint needs the session's
 * credentials, so the picture is fetched and shown from an object URL rather
 * than a plain `<img src>`. Clicking it opens the picture full screen, with
 * its own download button.
 */
export function ConversationGeneratedImage({
  src,
  filename,
}: ConversationGeneratedImageProps) {
  const { t } = useTranslation('chatKit');
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    setFailed(false);
    setObjectUrl(null);
    apiFetchBlob(src)
      .then((blob) => {
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setObjectUrl(created);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [src]);

  if (failed) {
    return (
      <p role="alert" className="px-1 text-xs text-destructive">
        {t('generatedAttachment.imageFailed')}
      </p>
    );
  }

  if (!objectUrl) {
    return (
      <div
        role="status"
        aria-label={t('generatedAttachment.imageLoading')}
        className="aspect-square w-full max-w-md animate-pulse rounded-lg bg-muted"
      />
    );
  }

  const alt = t('generatedAttachment.imageAlt', { filename });
  const downloadLabel = t('generatedAttachment.downloadFile', { filename });

  return (
    <>
      <figure className="group relative w-fit max-w-md">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t('generatedAttachment.openImage', { filename })}
          className="block cursor-zoom-in rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <img
            src={objectUrl}
            alt={alt}
            className="max-h-[32rem] w-auto max-w-full rounded-lg border border-border object-contain"
          />
        </button>
        <a
          href={objectUrl}
          download={filename}
          aria-label={downloadLabel}
          title={t('generatedAttachment.download')}
          className="absolute right-2 top-2 inline-flex size-8 items-center justify-center rounded-md bg-background/80 text-foreground shadow-sm backdrop-blur transition-opacity hover:bg-background focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          <Download className="size-4" aria-hidden="true" />
        </a>
      </figure>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex h-svh max-h-svh w-screen max-w-none items-center justify-center rounded-none border-0 bg-black/90 p-4 shadow-none sm:max-w-none sm:p-10"
        >
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <img
            src={objectUrl}
            alt={alt}
            className="max-h-full max-w-full object-contain"
          />
          <div className="absolute right-3 top-3 flex gap-2">
            <a
              href={objectUrl}
              download={filename}
              aria-label={downloadLabel}
              title={t('generatedAttachment.download')}
              className={iconButton}
            >
              <Download className="size-4" aria-hidden="true" />
            </a>
            <DialogClose
              aria-label={t('generatedAttachment.closeImage')}
              title={t('generatedAttachment.closeImage')}
              className={iconButton}
            >
              <X className="size-4" aria-hidden="true" />
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
