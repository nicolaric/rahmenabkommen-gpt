import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useDarkTheme } from '../hooks/use-dark-theme';
import { ViewerHeader } from './viewer-header';

type ImageViewerProps = {
  fileUrl: string;
  onClose: () => void;
  fileName: string;
};

/** A picture an answer shows, full screen, in the same frame as the PDF viewer. */
export default function ImageViewer({
  fileUrl,
  onClose,
  fileName,
}: ImageViewerProps) {
  const dark = useDarkTheme();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex h-dvh flex-col bg-slate-900"
      onClick={(e) => e.stopPropagation()}
    >
      <ViewerHeader fileUrl={fileUrl} fileName={fileName} onClose={onClose} />
      <div
        className="flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-10"
        // A checkerboard, so a light logo and a dark one both stay visible
        // where the picture is transparent.
        style={{
          backgroundColor: dark ? '#1f2937' : '#e5e7eb',
          backgroundImage: dark
            ? 'conic-gradient(#111827 25%, transparent 0 50%, #111827 0 75%, transparent 0)'
            : 'conic-gradient(#d1d5db 25%, transparent 0 50%, #d1d5db 0 75%, transparent 0)',
          backgroundSize: '24px 24px',
        }}
        onClick={onClose}
      >
        <img
          src={fileUrl}
          alt={fileName}
          className="max-h-full max-w-full object-contain"
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    </div>,
    document.body,
  );
}
