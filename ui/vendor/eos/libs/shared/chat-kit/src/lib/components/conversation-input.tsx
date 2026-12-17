import type {
  AvailableAgent,
  ConversationDocumentContext,
  DocumentMetadata,
} from '@yeos/data-access/api';
import { Button, Spinner } from '@yeos/shared/ui';
import {
  ArrowUpIcon,
  AtSign,
  AudioLines,
  BookOpen,
  Paperclip,
  Plus,
  Square,
  Tag,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ConversationAttachmentCard,
  attachmentTypeLabel,
} from './conversation-attachment-card';
import type { ConversationInputAttachment } from './conversation-attachment-card';
import { ConversationDocumentCard } from './conversation-document-card';
import {
  DocumentContextPicker,
  MENU_ITEM_CLASS,
  MENU_SEPARATOR_CLASS,
  MENU_SURFACE_CLASS,
  useDocumentContextPicker,
} from './document-context-picker';
import { QuoteCard } from './passage-ask-button';
import { attachmentSendBlocker } from '../hooks/use-conversation-attachments';
import { useComposerDictation } from '../hooks/use-composer-dictation';
import type { DictationTranscriber } from '../hooks/use-dictation';
import { useMentionAutocomplete } from '../hooks/use-mention-autocomplete';
import { AgentMentionBackdrop } from './agent-mention-backdrop';
import { splitAgentMentions } from './agent-mention';
import {
  ClipboardEvent,
  KeyboardEvent,
  ReactNode,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
} from 'react';

type ComposerMenuItem = {
  id: 'files' | 'library' | 'tags' | 'agent';
  icon: LucideIcon;
  title: string;
  description: string;
  onSelect: () => void;
  separatorBefore?: boolean;
};

interface ConversationInputProps {
  message: string;
  /** Sent question text, oldest first, scoped to this conversation. */
  messageHistory?: string[];
  conversationId?: string | null;
  setMessage: (value: string) => void;
  handleSendMessage: () => void;
  isButtonLoading?: boolean;
  isGenerating?: boolean;
  isCancelling?: boolean;
  handleCancel?: () => void;
  placeholder?: string;
  className?: string;
  agents?: AvailableAgent[];
  documentOptions?: DocumentMetadata[];
  onDocumentSearch?: (query: string) => Promise<DocumentMetadata[]>;
  documentContext?: ConversationDocumentContext;
  onDocumentContextChange?: (
    context: ConversationDocumentContext,
  ) => void | Promise<void>;
  /** A passage from an answer the next question refers to, sent as a quote. */
  quote?: string | null;
  onRemoveQuote?: () => void;
  /** Turns a dictated recording into text. Without it there is no microphone. */
  onTranscribe?: DictationTranscriber;
  /**
   * Takes the dictated question instead of the input: called with the text
   * so far while the user talks (from '' when listening starts) and once
   * with `final` when they are done. Dictation then also ends by itself
   * when the user stops talking.
   */
  onDictation?: (text: string, final: boolean) => void;
  /** Files added to the next question, shown above the textarea. */
  attachments?: ConversationInputAttachment[];
  /**
   * Takes files picked from the menu or pasted into the input. Without it
   * the input offers no file upload.
   */
  onAddFiles?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  /** The `accept` list of the file picker, e.g. ".pdf,.docx". */
  acceptedFileTypes?: string;
  /**
   * The app's own controls inside the input, before the send button, such as
   * a toggle for what the question searches. Hidden while dictating.
   */
  controls?: ReactNode;
}
/** Type and box of the composer's text, shared by the textarea and its mention backdrop. */
const TEXTAREA_TEXT_CLASS = 'pb-1.75 pt-1.5 px-1 text-base leading-normal';

const formatElapsed = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const ConversationInput = forwardRef<
  HTMLTextAreaElement,
  ConversationInputProps
>(
  (
    {
      message,
      messageHistory = [],
      conversationId,
      setMessage,
      handleSendMessage,
      isButtonLoading = false,
      isGenerating = false,
      isCancelling = false,
      handleCancel,
      placeholder,
      className = '',
      agents = [],
      documentOptions = [],
      onDocumentSearch,
      documentContext = {
        scope: 'default',
        document_ids: [],
        document_tags: [],
      },
      onDocumentContextChange,
      quote,
      onRemoveQuote,
      onTranscribe,
      onDictation,
      attachments = [],
      onAddFiles,
      onRemoveAttachment,
      acceptedFileTypes,
      controls,
    },
    forwardedRef,
  ) => {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const historyRef = useRef<{
      conversationId: string | null | undefined;
      entries: string[];
      index: number;
    } | null>(null);
    const placeCaretRef = useRef(false);
    const contextMenuRef = useRef<HTMLDivElement>(null);
    const contextPickerRef = useRef<HTMLDivElement>(null);
    const contextPickerTriggerRef = useRef<HTMLButtonElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const menuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const { t } = useTranslation('chatKit');
    const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
    const mention = useMentionAutocomplete({
      agents,
      message,
      setMessage,
      textareaRef,
    });
    const picker = useDocumentContextPicker({
      documentOptions,
      onDocumentSearch,
      documentContext,
      onDocumentContextChange,
    });
    const {
      dictation,
      canDictate,
      start: startDictation,
    } = useComposerDictation({
      message,
      setMessage,
      textareaRef,
      onTranscribe,
      onDictation,
    });
    const isRecording = dictation.state === 'recording';
    const isTranscribing = dictation.state === 'transcribing';
    const hasText = Boolean(message.trim());
    // A running dictation keeps the button until it ends, even if the user
    // types meanwhile; otherwise text turns it into send.
    const primaryAction: 'cancel' | 'dictation' | 'send' = isGenerating
      ? 'cancel'
      : isRecording || isTranscribing || (canDictate && !hasText)
        ? 'dictation'
        : 'send';
    const sendBlocker = attachmentSendBlocker(attachments);
    const sendBlockedReason =
      sendBlocker === 'uploading'
        ? t('attachments.waitForUpload')
        : sendBlocker === 'failed'
          ? t('attachments.removeFailed')
          : null;
    const canSend =
      !isGenerating && !isButtonLoading && hasText && !sendBlockedReason;

    useEffect(() => {
      adjustHeight();
      if (placeCaretRef.current) {
        textareaRef.current?.setSelectionRange(message.length, message.length);
        placeCaretRef.current = false;
      }
    }, [message]);

    useEffect(() => {
      historyRef.current = null;
    }, [conversationId]);

    const { open: openPicker, close: closePicker } = picker;
    const closeContextPicker = useCallback(() => {
      setIsContextMenuOpen(false);
      closePicker();
    }, [closePicker]);

    const openContextPicker = useCallback(
      (mode: 'documents' | 'tags') => {
        setIsContextMenuOpen(false);
        openPicker(mode);
      },
      [openPicker],
    );

    useEffect(() => {
      if (!isContextMenuOpen && !picker.mode) return;

      const handlePointerDown = (event: PointerEvent) => {
        const target = event.target;
        if (
          target instanceof Node &&
          (contextMenuRef.current?.contains(target) ||
            contextPickerRef.current?.contains(target) ||
            contextPickerTriggerRef.current?.contains(target))
        ) {
          return;
        }

        closeContextPicker();
      };

      const handleKeyDown = (event: globalThis.KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          const hadFocus =
            event.target instanceof Node &&
            (contextMenuRef.current?.contains(event.target) ||
              contextPickerRef.current?.contains(event.target));
          closeContextPicker();
          // Focus would otherwise be lost with the closing popup.
          if (hadFocus) contextPickerTriggerRef.current?.focus();
        }
      };

      document.addEventListener('pointerdown', handlePointerDown, true);
      document.addEventListener('keydown', handleKeyDown, true);

      return () => {
        document.removeEventListener('pointerdown', handlePointerDown, true);
        document.removeEventListener('keydown', handleKeyDown, true);
      };
    }, [closeContextPicker, picker.mode, isContextMenuOpen]);

    useImperativeHandle(
      forwardedRef,
      () => textareaRef.current as HTMLTextAreaElement,
      [],
    );

    // Mentions are drawn as chips by a backdrop behind the textarea.
    const backdropRef = useRef<HTMLDivElement>(null);
    const hasMention = splitAgentMentions(message).some(
      (segment) => segment.kind === 'mention',
    );
    const syncBackdropScroll = () => {
      if (backdropRef.current && textareaRef.current) {
        backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      }
    };
    useLayoutEffect(syncBackdropScroll);

    const adjustHeight = () => {
      const ta = textareaRef.current;
      if (!ta) return;

      ta.style.height = 'auto';
      ta.style.height = `${ta.scrollHeight}px`;
    };

    const menuItems: ComposerMenuItem[] = [];
    if (onAddFiles) {
      menuItems.push({
        id: 'files',
        icon: Paperclip,
        title: t('composerMenu.addFiles'),
        description: t('composerMenu.addFilesDescription'),
        onSelect: () => {
          closeContextPicker();
          fileInputRef.current?.click();
        },
      });
    }
    if (onDocumentContextChange) {
      menuItems.push(
        {
          id: 'library',
          icon: BookOpen,
          title: t('composerMenu.addFromLibrary'),
          description: t('composerMenu.addFromLibraryDescription'),
          onSelect: () => openContextPicker('documents'),
        },
        {
          id: 'tags',
          icon: Tag,
          title: t('composerMenu.filterByTag'),
          description: t('composerMenu.filterByTagDescription'),
          onSelect: () => openContextPicker('tags'),
        },
      );
    }
    if (mention.activeAgents.length > 0) {
      menuItems.push({
        id: 'agent',
        icon: AtSign,
        title: t('composerMenu.askAgent'),
        description: t('composerMenu.askAgentDescription'),
        onSelect: () => {
          closeContextPicker();
          mention.start();
        },
        separatorBefore: menuItems.length > 0,
      });
    }

    // The first item takes focus when the menu opens, so it can be used
    // from the keyboard right away.
    useEffect(() => {
      if (!isContextMenuOpen) return;
      menuItemRefs.current[0]?.focus();
    }, [isContextMenuOpen]);

    const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      const items = menuItemRefs.current
        .slice(0, menuItems.length)
        .filter((item): item is HTMLButtonElement => Boolean(item));
      if (!items.length) return;
      const currentIndex = items.findIndex(
        (item) => item === document.activeElement,
      );
      let nextIndex: number | null = null;
      if (event.key === 'ArrowDown') {
        nextIndex = currentIndex + 1 >= items.length ? 0 : currentIndex + 1;
      } else if (event.key === 'ArrowUp') {
        nextIndex = currentIndex - 1 < 0 ? items.length - 1 : currentIndex - 1;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else if (event.key === 'End') {
        nextIndex = items.length - 1;
      } else if (event.key === 'Tab') {
        closeContextPicker();
        return;
      }
      if (nextIndex === null) return;
      event.preventDefault();
      items[nextIndex]?.focus();
    };

    const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
      if (!onAddFiles) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (!files.length) return;
      // Copying from Office apps puts a picture of the selection next to its
      // text; that paste is meant as text. A browser's "Copy image" also adds
      // HTML (the <img> tag) but no text, so it uploads like a screenshot.
      if (event.clipboardData.getData('text/plain').trim()) return;
      event.preventDefault();
      onAddFiles(files);
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (mention.handleKeyDown(event)) return;

      if (
        (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.nativeEvent.isComposing &&
        !isRecording &&
        !isTranscribing &&
        !isContextMenuOpen &&
        !picker.mode
      ) {
        let history = historyRef.current;
        if (
          history &&
          (history.conversationId !== conversationId ||
            message !== (history.entries[history.index] ?? ''))
        ) {
          historyRef.current = null;
          history = null;
        }
        if (!history && message === '' && event.key === 'ArrowUp') {
          const entries = messageHistory.filter((text) => text.trim());
          if (entries.length) {
            history = { conversationId, entries, index: entries.length };
            historyRef.current = history;
          }
        }
        if (history) {
          event.preventDefault();
          history.index = Math.max(
            0,
            Math.min(
              history.entries.length,
              history.index + (event.key === 'ArrowUp' ? -1 : 1),
            ),
          );
          const text = history.entries[history.index] ?? '';
          placeCaretRef.current = text !== message;
          if (text === message) {
            event.currentTarget.setSelectionRange(text.length, text.length);
          }
          setMessage(text);
          if (history.index === history.entries.length)
            historyRef.current = null;
          return;
        }
      }

      // Enter sends; Shift, Cmd or Ctrl with it starts a new line.
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        event.preventDefault();
        if (canSend) handleSendMessage();
      }
    };

    return (
      <div
        data-conversation-input-container="true"
        className={`
        relative w-full flex flex-col
        border border-gray-200 dark:border-gray-700
        rounded-[32px] px-4 py-2.5
        bg-white dark:bg-zinc-900
        ${className}
    `}
      >
        {quote ? (
          /* The quoted passage is shown, not edited: it is attached to the
             question when it is sent. */
          <QuoteCard
            className="mb-2"
            text={quote}
            onRemove={onRemoveQuote}
            removeLabel={t('actions.removeQuote')}
          />
        ) : null}

        {((onDocumentContextChange && picker.activeItems.length > 0) ||
          attachments.length > 0) && (
          /* Attachment cards sit inside the input surface, above the
                 textarea row, so context reads as part of the composer. */
          <div className="mb-2 flex flex-wrap gap-2">
            {attachments.map((attachment) => (
              <ConversationAttachmentCard
                key={attachment.id}
                attachment={attachment}
                statusLabel={
                  attachment.state === 'uploading'
                    ? t('attachments.uploading')
                    : attachment.state === 'processing'
                      ? t('attachments.processing')
                      : attachment.state === 'failed'
                        ? attachment.error || t('attachments.failed')
                        : (attachmentTypeLabel(
                            attachment.name,
                            attachment.fileType,
                          ) ?? t('attachments.file'))
                }
                onRemove={
                  onRemoveAttachment
                    ? () => onRemoveAttachment(attachment.id)
                    : undefined
                }
                removeLabel={`${t('attachments.remove')}: ${attachment.name}`}
              />
            ))}
            {(onDocumentContextChange ? picker.activeItems : []).map((item) => (
              <ConversationDocumentCard
                key={item.value}
                label={item.label}
                description={item.description}
                kind={documentContext.scope === 'tagged' ? 'tag' : 'document'}
                onRemove={() => picker.removeItem(item.value)}
                removeLabel={`${t('documentContext.remove')}: ${item.label}`}
              />
            ))}
          </div>
        )}

        <div className="flex w-full items-end gap-2">
          {menuItems.length > 0 && isContextMenuOpen && (
            <div
              ref={contextMenuRef}
              role="menu"
              aria-label={t('composerMenu.label')}
              aria-orientation="vertical"
              className={`absolute bottom-full left-2 z-50 mb-2 w-[min(20rem,calc(100vw-1.5rem))] ${MENU_SURFACE_CLASS}`}
              data-testid="conversation-document-context-menu"
              onKeyDown={handleMenuKeyDown}
            >
              {menuItems.map((item, index) => {
                const Icon = item.icon;
                return (
                  <div key={item.id}>
                    {item.separatorBefore ? (
                      <div role="separator" className={MENU_SEPARATOR_CLASS} />
                    ) : null}
                    <button
                      ref={(element) => {
                        menuItemRefs.current[index] = element;
                      }}
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      className={MENU_ITEM_CLASS}
                      onClick={item.onSelect}
                      data-testid={`conversation-menu-${item.id}`}
                    >
                      <Icon className="size-[1.125rem]" />
                      <span className="shrink-0 text-zinc-900 dark:text-zinc-100">
                        {item.title}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-zinc-500 dark:text-zinc-400">
                        {item.description}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {onAddFiles && (
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept={acceptedFileTypes}
              data-testid="conversation-file-input"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                // Cleared so picking the same file again still fires.
                event.target.value = '';
                if (files.length) onAddFiles(files);
              }}
            />
          )}

          {onDocumentContextChange && (
            <DocumentContextPicker
              picker={picker}
              documentContext={documentContext}
              onClose={closeContextPicker}
              containerRef={contextPickerRef}
            />
          )}

          {menuItems.length > 0 && (
            <button
              ref={contextPickerTriggerRef}
              type="button"
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              onClick={() => {
                if (isContextMenuOpen || picker.mode) {
                  closeContextPicker();
                  return;
                }

                setIsContextMenuOpen(true);
              }}
              aria-label={t('composerMenu.open')}
              aria-haspopup="menu"
              aria-expanded={isContextMenuOpen}
              data-testid="conversation-document-context-button"
            >
              <Plus className="h-5 w-5" />
            </button>
          )}

          <div className="relative flex min-w-0 flex-1">
            {hasMention && (
              <AgentMentionBackdrop
                ref={backdropRef}
                text={message}
                className={TEXTAREA_TEXT_CLASS}
              />
            )}
            <textarea
              ref={textareaRef}
              data-conversation-input="true"
              value={message}
              onChange={(e) => {
                historyRef.current = null;
                const nextValue = e.target.value;
                const command = nextValue.trim().toLowerCase();
                if (command === '/documents' || command === '/tags') {
                  openContextPicker(command === '/tags' ? 'tags' : 'documents');
                  setMessage('');
                  return;
                }
                setMessage(nextValue);
                adjustHeight();
                mention.update(nextValue, e.target.selectionStart);
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              /* The dictated text is written in as it arrives; typing at the
               same time would be overwritten. */
              readOnly={!onDictation && (isRecording || isTranscribing)}
              onClick={() =>
                mention.update(
                  textareaRef.current?.value ?? message,
                  textareaRef.current?.selectionStart ?? null,
                )
              }
              onKeyUp={() =>
                mention.update(
                  textareaRef.current?.value ?? message,
                  textareaRef.current?.selectionStart ?? null,
                )
              }
              placeholder={placeholder ?? t('askYourQuestion')}
              rows={1}
              onScroll={syncBackdropScroll}
              onSelect={mention.keepCaretOutOfMentions}
              className={`
                relative w-full min-w-0 resize-none
                ${hasMention ? 'bg-transparent text-transparent' : 'bg-inherit text-zinc-900 dark:text-zinc-100'}
                ${TEXTAREA_TEXT_CLASS}
                min-h-[24px] max-h-64
                outline-none overflow-y-auto scrollbar-hide
                caret-[var(--primary)]
            `}
              style={{ height: 'auto' }}
            />
          </div>

          {mention.isOpen && (
            <div
              className="absolute bottom-full left-4 right-4 mb-2 z-50"
              data-testid="agent-mention-dropdown"
            >
              <div className="max-h-56 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-md dark:border-gray-700 dark:bg-zinc-900">
                {mention.filteredAgents.map((agent, index) => (
                  <button
                    key={agent.id}
                    type="button"
                    className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                      index === mention.highlightedIndex
                        ? 'bg-gray-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                        : 'text-zinc-700 hover:bg-gray-50 dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => mention.select(agent)}
                    data-testid={`agent-mention-option-${agent.id}`}
                  >
                    {agent.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* One primary button: talk while the input is empty, send once
              there is text, stop while an answer is generated. */}
          <div
            className="mb-0.5 flex shrink-0 items-center gap-1.5"
            /* A disabled button shows no tooltip of its own, so the reason
               sending waits sits on its wrapper. */
            title={
              primaryAction === 'send' && sendBlockedReason
                ? sendBlockedReason
                : undefined
            }
            data-testid="conversation-send-wrapper"
          >
            {controls && !isRecording && (
              <div
                className="flex min-w-0 items-center"
                data-testid="conversation-input-controls"
              >
                {controls}
              </div>
            )}
            {isRecording && (
              <span className="flex items-center gap-1.5 text-sm tabular-nums text-red-600 dark:text-red-400">
                {/* Phrases already spoken that are still being written out. */}
                {dictation.pendingPhrases > 0 && (
                  <Spinner
                    className="h-3 w-3 text-muted-foreground"
                    data-testid="dictation-pending"
                  />
                )}
                <span data-testid="dictation-elapsed">
                  {formatElapsed(dictation.elapsedMs)}
                </span>
              </span>
            )}
            <Button
              size="icon"
              className={`
                    h-9 w-9 rounded-full
                    ${
                      isRecording
                        ? 'bg-red-600 hover:bg-red-500 text-white dark:bg-red-600 dark:hover:bg-red-500 dark:text-white'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-950'
                    }
                    disabled:opacity-40 shadow-sm
                `}
              onClick={
                primaryAction === 'cancel'
                  ? handleCancel
                  : primaryAction === 'dictation'
                    ? () => {
                        if (isRecording) {
                          dictation.stop();
                          return;
                        }
                        startDictation();
                      }
                    : handleSendMessage
              }
              disabled={
                primaryAction === 'cancel'
                  ? !handleCancel || isCancelling
                  : primaryAction === 'dictation'
                    ? isTranscribing
                    : !canSend
              }
              aria-pressed={
                primaryAction === 'dictation' ? isRecording : undefined
              }
              aria-label={
                primaryAction === 'cancel'
                  ? t('actions.stopGenerating')
                  : primaryAction === 'send'
                    ? t('actions.send')
                    : isTranscribing
                      ? t('dictation.transcribing')
                      : isRecording
                        ? t('dictation.stop')
                        : t('dictation.start')
              }
              data-testid={
                primaryAction === 'dictation'
                  ? 'conversation-dictation-button'
                  : 'conversation-send-button'
              }
            >
              {isCancelling || isButtonLoading || isTranscribing ? (
                <Spinner className="h-4 w-4" />
              ) : primaryAction === 'cancel' ? (
                <Square className="h-4 w-4" strokeWidth={2.5} />
              ) : isRecording ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : primaryAction === 'dictation' ? (
                <AudioLines className="h-5 w-5" strokeWidth={2.25} />
              ) : (
                <ArrowUpIcon className="h-4 w-4" strokeWidth={2.5} />
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  },
);
