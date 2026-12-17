import { useCallback, useRef, useState } from 'react';

/**
 * Downloads a deltos version's PDF. The first download of a version waits
 * while the PDF is made (up to a minute), so the panel shows progress, and a
 * failure stays visible after the menu closes.
 */
export type DeltosPdfDownload = (
  deltosId: string,
  version: number,
) => Promise<{ blob: Blob; filename: string }>;

export type DeltosPdfState = 'idle' | 'preparing' | 'failed';

export function useDeltosPdf(
  download: DeltosPdfDownload | undefined,
  /** Called after a file was saved, e.g. to count downloads. */
  onDownloaded?: () => void,
) {
  const [state, setState] = useState<DeltosPdfState>('idle');
  const running = useRef(false);

  const start = useCallback(
    async (deltosId: string, version: number) => {
      if (!download || running.current) return;
      running.current = true;
      setState('preparing');
      try {
        const { blob, filename } = await download(deltosId, version);
        saveBlob(blob, filename);
        setState('idle');
        onDownloaded?.();
      } catch {
        setState('failed');
      } finally {
        running.current = false;
      }
    },
    [download, onDownloaded],
  );
  const dismiss = useCallback(() => setState('idle'), []);
  return { state, start, dismiss, available: Boolean(download) };
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers read the blob after click() returns.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
