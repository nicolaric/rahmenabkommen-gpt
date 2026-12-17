import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { CitationViewer } from './citations';
import DocxViewer from './docx-viewer.lazy';
import ImageViewer from './image-viewer.lazy';
import PdfViewer from './pdf-viewer.lazy';
import VideoViewer from './video-viewer.lazy';

type CitationViewerContextValue = {
  open: (viewer: CitationViewer) => void;
  isOpen: boolean;
};

const CitationViewerContext = createContext<CitationViewerContextValue | null>(
  null,
);

/** The conversation's viewer, or null outside a conversation (previews, tests). */
export function useOptionalCitationViewer(): CitationViewerContextValue | null {
  return useContext(CitationViewerContext);
}

/** Opens a cited file in the conversation's viewer. */
export function useCitationViewer(): CitationViewerContextValue {
  const context = useContext(CitationViewerContext);
  if (!context) {
    throw new Error('useCitationViewer needs a CitationViewerProvider');
  }
  return context;
}

/** The one viewer of cited files a conversation shows at a time. */
export function CitationViewerProvider({ children }: { children: ReactNode }) {
  const [viewer, setViewer] = useState<CitationViewer | null>(null);
  const open = useCallback((next: CitationViewer) => setViewer(next), []);
  const value = useMemo(
    () => ({ open, isOpen: viewer !== null }),
    [open, viewer],
  );
  const close = useCallback(() => setViewer(null), []);

  return (
    <CitationViewerContext.Provider value={value}>
      {children}
      {viewer ? (
        <Suspense fallback={null}>
          {viewer.kind === 'pdf' ? (
            <PdfViewer
              fileUrl={viewer.fileUrl}
              fileName={viewer.fileName}
              highlightedText={viewer.snippet}
              highlightPages={viewer.pages}
              initialPage={viewer.pages[0] ?? 1}
              onClose={close}
            />
          ) : viewer.kind === 'image' ? (
            <ImageViewer
              fileUrl={viewer.fileUrl}
              fileName={viewer.fileName}
              onClose={close}
            />
          ) : viewer.kind === 'docx' ? (
            <DocxViewer
              fileUrl={viewer.fileUrl}
              fileName={viewer.fileName}
              onClose={close}
            />
          ) : (
            <VideoViewer
              fileUrl={viewer.fileUrl}
              fileName={viewer.fileName}
              onClose={close}
            />
          )}
        </Suspense>
      ) : null}
    </CitationViewerContext.Provider>
  );
}
