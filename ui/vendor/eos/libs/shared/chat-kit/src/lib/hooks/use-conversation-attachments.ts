import {
  deleteConversationAttachment,
  getApiErrorMessage,
  getApiErrorStatus,
  isConversationAttachmentTerminal,
  listConversationAttachments,
  uploadConversationAttachments,
  type ConversationAttachment,
} from '@yeos/data-access/api';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ConversationInputAttachment } from '../components/conversation-attachment-card';

/**
 * The file picker's `accept` list: the formats the library takes, plus images,
 * whose text is read (OCR) for the conversation only.
 */
export const CONVERSATION_ATTACHMENT_ACCEPT =
  '.pdf,.docx,.dotx,.md,.html,.txt,.csv,.xlsx,.xml,.pptx,.eml,.mp4,.mov,.avi,' +
  '.mkv,.webm,.mp3,.m4a,.wav,.ogg,.opus,.flac,.png,.jpg,.jpeg,.webp,.bmp,' +
  '.tif,.tiff';

/** Images only, for apps where files are pasted or picked as pictures. */
export const CONVERSATION_IMAGE_ACCEPT =
  '.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff';

const CONVERSATION_ATTACHMENT_POLL_INTERVAL_MS = 2_000;

/**
 * The calls the hook makes. The default goes to eos-api directly; an app
 * behind its own proxy (chat-ui) passes calls that go through it.
 */
export type ConversationAttachmentClient = {
  upload: (files: File[]) => Promise<{ attachments: ConversationAttachment[] }>;
  list: (ids: string[]) => Promise<{ attachments: ConversationAttachment[] }>;
  remove: (id: string) => Promise<unknown>;
};

type AttachmentEntry = {
  /** Local key, stable from the moment the file is added. */
  key: string;
  name: string;
  /** Set once the upload succeeded. */
  attachment: ConversationAttachment | null;
  uploadError: string | null;
};

type UseConversationAttachmentsOptions = {
  /** Scope of the default client; unused with a custom `client`. */
  organizationId?: string;
  workspaceId?: string;
  /**
   * Files belong to one conversation; a new key (another conversation)
   * starts with an empty list.
   */
  scopeKey?: string;
  client?: ConversationAttachmentClient;
};

/**
 * Files can be sent once the upload supplies an ID. The worker waits for
 * document processing; locally failed files must still be removed first.
 */
export function attachmentSendBlocker(
  items: ReadonlyArray<Pick<ConversationInputAttachment, 'state'>>,
): 'uploading' | 'failed' | null {
  if (items.some((item) => item.state === 'uploading')) return 'uploading';
  return items.some((item) => item.state === 'failed') ? 'failed' : null;
}

/**
 * An image with no text in it (a photo) is still worth sending: models that
 * can see images look at the picture itself.
 */
const isEmptyImage = (attachment: ConversationAttachment | null) =>
  attachment?.status === 'empty' && attachment.file_type === 'image';

const isReady = (attachment: ConversationAttachment | null) =>
  attachment?.status === 'processed' ||
  attachment?.status === 'ready' ||
  isEmptyImage(attachment);

/**
 * Files added to the next question of a conversation: uploads them as
 * drafts, follows their processing until it ends and removes them again.
 */
export function useConversationAttachments({
  organizationId,
  workspaceId,
  scopeKey,
  client: customClient,
}: UseConversationAttachmentsOptions) {
  const { t } = useTranslation('chatKit');
  const client = useMemo<ConversationAttachmentClient>(
    () =>
      customClient ?? {
        upload: (files) =>
          uploadConversationAttachments(files, organizationId ?? '', {
            workspaceId,
          }),
        list: (ids) =>
          listConversationAttachments(ids, organizationId ?? '', {
            workspaceId,
          }),
        remove: (id) =>
          deleteConversationAttachment(id, organizationId ?? '', {
            workspaceId,
          }),
      },
    [customClient, organizationId, workspaceId],
  );
  const [entries, setEntries] = useState<AttachmentEntry[]>([]);
  // Files removed while still uploading: their draft is deleted once the
  // upload returns it.
  const removedKeysRef = useRef(new Set<string>());

  useEffect(() => {
    setEntries([]);
    removedKeysRef.current.clear();
  }, [organizationId, workspaceId, scopeKey]);

  const uploadErrorMessage = useCallback(
    (error: unknown, name: string) => {
      const status = getApiErrorStatus(error);
      if (status === 413)
        return t('attachments.errors.tooLarge', {
          name,
        });
      if (status === 415) return t('attachments.errors.unsupported', { name });
      return getApiErrorMessage(
        error,
        t('attachments.errors.uploadFailed', { name }),
      );
    },
    [t],
  );

  const addFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      const added = files.map((file) => ({
        file,
        entry: {
          key: crypto.randomUUID(),
          name: file.name,
          attachment: null,
          uploadError: null,
        } satisfies AttachmentEntry,
      }));
      setEntries((current) => [...current, ...added.map(({ entry }) => entry)]);

      // One request per file, so one rejected file does not take the
      // others down with it.
      for (const { file, entry } of added) {
        void client
          .upload([file])
          .then(({ attachments }) => {
            const attachment = attachments[0];
            if (!attachment) throw new Error('No attachment returned');
            if (removedKeysRef.current.has(entry.key)) {
              removedKeysRef.current.delete(entry.key);
              void client.remove(attachment.id).catch(() => undefined);
              return;
            }
            setEntries((current) =>
              current.map((item) =>
                item.key === entry.key ? { ...item, attachment } : item,
              ),
            );
          })
          .catch((error: unknown) => {
            if (removedKeysRef.current.delete(entry.key)) return;
            const message = uploadErrorMessage(error, file.name);
            toast.error(message);
            setEntries((current) =>
              current.map((item) =>
                item.key === entry.key
                  ? { ...item, uploadError: message }
                  : item,
              ),
            );
          });
      }
    },
    [client, uploadErrorMessage],
  );

  const remove = useCallback(
    (key: string) => {
      const entry = entries.find((item) => item.key === key);
      if (!entry) return;
      setEntries((current) => current.filter((item) => item.key !== key));

      if (!entry.attachment) {
        // Still uploading: drop the draft once it arrives. A failed upload
        // left nothing behind on the server.
        if (!entry.uploadError) removedKeysRef.current.add(key);
        return;
      }
      if (entry.attachment.conversation_id) return;

      void client.remove(entry.attachment.id).catch((error: unknown) => {
        // Already gone is what removing wanted.
        if (getApiErrorStatus(error) === 404) return;
        toast.error(
          getApiErrorMessage(error, t('attachments.errors.removeFailed')),
        );
      });
    },
    [client, entries, t],
  );

  /** Forget the files after they were sent with a question. */
  const clear = useCallback(() => {
    setEntries([]);
  }, []);

  /**
   * Put files back after their question could not be sent: the server keeps
   * them as drafts, so they can go out with the next attempt.
   */
  const restore = useCallback((attachments: ConversationAttachment[]) => {
    setEntries((prev) => {
      const present = new Set(
        prev.flatMap(({ attachment }) => (attachment ? [attachment.id] : [])),
      );
      const restored = attachments
        .filter((attachment) => !present.has(attachment.id))
        .map((attachment) => ({
          key: attachment.id,
          name: attachment.name,
          attachment,
          uploadError: null,
        }));
      return [...restored, ...prev];
    });
  }, []);

  const pendingIds = useMemo(
    () =>
      entries.flatMap(({ attachment }) =>
        attachment && !isConversationAttachmentTerminal(attachment.status)
          ? [attachment.id]
          : [],
      ),
    [entries],
  );
  const pendingKey = pendingIds.join(',');
  // Bumped after every refresh so the next one is scheduled even when
  // nothing changed.
  const [pollRound, setPollRound] = useState(0);

  // Follow processing until every uploaded file has ended up somewhere.
  useEffect(() => {
    if (!pendingKey) return;
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      void client
        .list(pendingKey.split(','))
        .then(({ attachments }) => {
          if (cancelled) return;
          const byId = new Map(
            attachments.map((attachment) => [attachment.id, attachment]),
          );
          setEntries((current) =>
            current.map((entry) => {
              const next = entry.attachment && byId.get(entry.attachment.id);
              return next ? { ...entry, attachment: next } : entry;
            }),
          );
        })
        .catch((error: unknown) => {
          // The next round asks again; a hiccup is not worth a toast.
          console.error('Failed to refresh conversation attachments:', error);
        })
        .finally(() => {
          if (!cancelled) setPollRound((round) => round + 1);
        });
    }, CONVERSATION_ATTACHMENT_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [client, pendingKey, pollRound]);

  const items = useMemo<ConversationInputAttachment[]>(
    () =>
      entries.map((entry) => {
        const { attachment } = entry;
        if (!attachment) {
          return {
            id: entry.key,
            name: entry.name,
            state: entry.uploadError ? 'failed' : 'uploading',
            error: entry.uploadError,
          };
        }
        const base = {
          id: entry.key,
          name: attachment.name,
          fileType: attachment.file_type,
        };
        if (attachment.status === 'failed') {
          return {
            ...base,
            state: 'failed',
            error: t('attachments.errors.processingFailed'),
          };
        }
        // Nothing could be read from it, so it would add nothing to the
        // answer; it has to be removed like a failed one.
        if (attachment.status === 'empty' && !isEmptyImage(attachment)) {
          return {
            ...base,
            state: 'failed',
            error: t('attachments.errors.empty'),
          };
        }
        return {
          ...base,
          state: isReady(attachment) ? 'ready' : 'processing',
        };
      }),
    [entries, t],
  );

  const sendableAttachments = useMemo(
    () =>
      entries
        .map((entry) => entry.attachment)
        .filter((attachment): attachment is ConversationAttachment =>
          Boolean(
            attachment &&
            (isReady(attachment) ||
              !isConversationAttachmentTerminal(attachment.status)),
          ),
        ),
    [entries],
  );
  const blocker = attachmentSendBlocker(items);

  return {
    items,
    addFiles,
    remove,
    clear,
    restore,
    sendableAttachments,
    /** Whether every file is uploaded and no failure is known yet. */
    canSend: blocker === null,
  };
}

export type ConversationAttachments = ReturnType<
  typeof useConversationAttachments
>;
