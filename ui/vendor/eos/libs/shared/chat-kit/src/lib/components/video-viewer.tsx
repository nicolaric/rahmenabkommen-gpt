import { createPortal } from 'react-dom';
import { ViewerHeader } from './viewer-header';

type VideoViewerProps = {
    fileUrl: string;
    onClose: () => void;
    fileName: string;
};

export default function VideoViewer({
    fileUrl,
    onClose,
    fileName,
}: VideoViewerProps) {
    return createPortal(
        <div
            className="fixed inset-0 z-[100] bg-slate-900 flex flex-col h-dvh"
            onClick={(e) => e.stopPropagation()}
        >
            <ViewerHeader
                fileUrl={fileUrl}
                fileName={fileName}
                onClose={onClose}
            />

            <div className="flex-1 bg-black flex items-center justify-center overflow-hidden">
                <video
                    controls
                    className="max-w-full max-h-full"
                    src={fileUrl}
                >
                    Your browser does not support the video tag.
                </video>
            </div>
        </div>,
        document.body,
    );
}
