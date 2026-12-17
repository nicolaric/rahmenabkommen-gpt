import {
  apiFetchBlob,
  generatedAttachmentUrl,
  isApiErrorStatus,
  saveGeneratedAttachmentToDocuments,
  type GeneratedAttachment,
} from '@yeos/data-access/api';
import { Check, FolderPlus, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCitationViewer } from './citation-viewer';
import { ConversationDocumentCard } from './conversation-document-card';
import { ConversationGeneratedImage } from './conversation-generated-image';

const IMAGE_FORMATS = new Set(['png', 'jpg', 'webp']);
const VIEWER_KINDS = new Map<string, 'pdf' | 'docx'>([
  ['pdf', 'pdf'],
  ['docx', 'docx'],
]);

export interface ConversationGeneratedAttachmentProps {
  organizationId?: string;
  workspaceId?: string;
  attachment: GeneratedAttachment;
  /**
   * Offers to copy the file into the organization's documents. Only for
   * viewers who may upload documents there (organization admins).
   */
  canSaveToDocuments?: boolean;
}

/** `duplicate`: the documents already hold a file with this content. */
type SaveState = 'idle' | 'saving' | 'saved' | 'duplicate' | 'failed';

export function ConversationGeneratedAttachment({
  organizationId,
  workspaceId,
  attachment,
  canSaveToDocuments = false,
}: ConversationGeneratedAttachmentProps) {
  const { t } = useTranslation('chatKit');
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const viewer = useCitationViewer();
  const downloadUrl = generatedAttachmentUrl(
    attachment.download_path,
    organizationId,
    { workspaceId },
  );

  const handleDownload = async () => {
    setIsDownloading(true);
    setError(false);
    try {
      const blob = await apiFetchBlob(downloadUrl);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = attachment.filename;
      link.click();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setError(true);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSaveToDocuments = async () => {
    setSaveState('saving');
    try {
      await saveGeneratedAttachmentToDocuments(
        attachment.download_path,
        organizationId,
        { workspaceId },
      );
      setSaveState('saved');
    } catch (saveError) {
      setSaveState(isApiErrorStatus(saveError, 409) ? 'duplicate' : 'failed');
    }
  };

  // Pictures are shown in the answer itself, with their own download button.
  const isImage =
    IMAGE_FORMATS.has(attachment.format?.toLowerCase()) ||
    Boolean(attachment.mime_type?.startsWith('image/'));
  if (isImage && attachment.status === 'ready') {
    return (
      <ConversationGeneratedImage
        src={downloadUrl}
        filename={attachment.filename}
      />
    );
  }

  // PDFs and Word documents open in the in-browser viewer, which has its own
  // download button; every other format downloads straight away.
  const viewerKind = VIEWER_KINDS.get(attachment.format.toLowerCase());
  const opensInViewer = viewerKind !== undefined;

  const format = attachment.format.toUpperCase();
  const description = isDownloading
    ? t('generatedAttachment.downloading')
    : attachment.status === 'ready'
      ? `${format} · ${t(opensInViewer ? 'generatedAttachment.open' : 'generatedAttachment.download')}`
      : `${format} · ${t('generatedAttachment.unavailable')}`;

  const isInDocuments = saveState === 'saved' || saveState === 'duplicate';
  const SaveIcon =
    saveState === 'saving' ? Loader2 : isInDocuments ? Check : FolderPlus;

  return (
    <div className="max-w-md space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <ConversationDocumentCard
          label={attachment.filename}
          description={description}
          onClick={
            viewerKind
              ? () =>
                  viewer.open({
                    kind: viewerKind,
                    fileUrl: downloadUrl,
                    fileName: attachment.filename,
                    pages: [],
                  })
              : handleDownload
          }
          disabled={isDownloading || attachment.status !== 'ready'}
          ariaLabel={t(
            opensInViewer
              ? 'generatedAttachment.openFile'
              : 'generatedAttachment.downloadFile',
            { filename: attachment.filename },
          )}
        />
        {canSaveToDocuments && attachment.status === 'ready' && (
          <button
            type="button"
            onClick={handleSaveToDocuments}
            disabled={saveState === 'saving' || isInDocuments}
            aria-label={
              saveState === 'idle' || saveState === 'failed'
                ? t('generatedAttachment.addFileToDocuments', {
                    filename: attachment.filename,
                  })
                : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none"
          >
            <SaveIcon
              className={`size-3.5 ${saveState === 'saving' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span aria-live="polite">
              {saveState === 'saving'
                ? t('generatedAttachment.addingToDocuments')
                : saveState === 'saved'
                  ? t('generatedAttachment.addedToDocuments')
                  : saveState === 'duplicate'
                    ? t('generatedAttachment.alreadyInDocuments')
                    : t('generatedAttachment.addToDocuments')}
            </span>
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="px-1 text-xs text-destructive">
          {t('generatedAttachment.downloadFailed')}
        </p>
      )}
      {saveState === 'failed' && (
        <p role="alert" className="px-1 text-xs text-destructive">
          {t('generatedAttachment.addToDocumentsFailed')}
        </p>
      )}
    </div>
  );
}
