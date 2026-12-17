import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { ViewerHeader } from './viewer-header';

export default function AudioViewer({
  fileUrl,
  fileName,
  onClose,
}: {
  fileUrl: string;
  fileName: string;
  onClose: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage?.split('-')[0];
  const error =
    language === 'de'
      ? 'Audio kann nicht abgespielt werden. Lade die Datei herunter, um sie zu öffnen.'
      : language === 'fr'
        ? 'Impossible de lire cet audio. Téléchargez le fichier pour l’ouvrir.'
        : 'Unable to play this audio. Download the file to open it.';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={fileName}
      className="fixed inset-0 z-[100] flex h-dvh flex-col bg-background text-foreground"
      onClick={(event) => event.stopPropagation()}
    >
      <ViewerHeader fileUrl={fileUrl} fileName={fileName} onClose={onClose} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <audio
          key={fileUrl}
          controls
          preload="metadata"
          aria-label={fileName}
          className="w-full max-w-xl"
          src={fileUrl}
          onError={() => setFailed(true)}
        />
        {failed && <p role="alert">{error}</p>}
      </div>
    </div>,
    document.body,
  );
}
