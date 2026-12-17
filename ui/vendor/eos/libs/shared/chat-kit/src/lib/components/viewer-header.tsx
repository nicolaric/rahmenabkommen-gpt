import { Button } from '@yeos/shared/ui';
import { Download, X } from 'lucide-react';
import { useEffect } from 'react';

type ViewerHeaderProps = {
  fileUrl: string;
  fileName: string;
  onClose: () => void;
};

/** Top bar of the full-screen file viewers: name, download and close. */
export function ViewerHeader({
  fileUrl,
  fileName,
  onClose,
}: ViewerHeaderProps) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [onClose]);

  return (
    <div className="h-14 bg-background text-foreground border-b border-border flex items-center justify-between gap-2 px-4 shrink-0">
      <span className="truncate font-medium">{fileName}</span>
      <div className="flex items-center gap-2">
        <Button asChild size="icon" variant="outline">
          <a href={fileUrl} download={fileName}>
            <Download />
          </a>
        </Button>
        <Button onClick={onClose} size="icon" variant="outline">
          <X />
        </Button>
      </div>
    </div>
  );
}
