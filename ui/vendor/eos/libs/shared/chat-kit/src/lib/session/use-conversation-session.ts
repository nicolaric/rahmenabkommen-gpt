import {
  getApiErrorMessage,
  type ConversationAttachment,
  type ConversationDocumentContext,
} from '@yeos/data-access/api';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { quotePassage } from '../components/passage-ask-button';
import type { ConversationAttachments } from '../hooks/use-conversation-attachments';
import {
  openaiConversationStreamManager,
  type ConversationStreamMessage,
  type OpenAIConversationStreamState,
} from '../streams/openai-stream-manager';
import { useOpenAIConversationStreams } from '../streams/use-openai-conversation-streams';
import { mergeStreamMessage } from './merge-stream-message';

/** The question being dictated, shown as a bubble until it is sent. */
export type DictatingMessage = {
  id: 'dictation';
  question: string;
  dictating: true;
};

export type ConversationViewMessage =
  | ConversationStreamMessage
  | DictatingMessage;

export type ConversationSessionOptions = {
  /** The open conversation; unset for a new one, named by its first answer. */
  conversationId?: string | null;
  organizationId?: string;
  workspaceId?: string;
  /** The saved messages; the session starts over from them when they change. */
  messages?: ConversationStreamMessage[];
  documentContext?: ConversationDocumentContext | null;
  requireDocumentSources?: boolean;
  /** Files for the next question; they go out with it. */
  attachments?: ConversationAttachments;
  /**
   * A question the API refused. Its text is back in the composer; without a
   * handler the error is shown as a toast.
   */
  onSendError?: (error: unknown, question: string) => void;
  /**
   * Where the first question of a new conversation is asked, e.g. a group
   * chat created for it; unset asks in a new private conversation.
   */
  conversationFor?: () => Promise<string | undefined>;
  /**
   * A resumed answer was over already: nothing will stream, the saved
   * conversation (the one given, which a new chat may only have gotten
   * while answering) shows how it ended.
   */
  onStreamGone?: (conversationId: string | null) => void;
  /** A question went out (not an edit or a resumed answer). */
  onSent?: (sent: SentQuestion) => void;
};

/** What `onSent` learns about a question, e.g. for analytics. */
export type SentQuestion = {
  /** The first question, which starts the conversation. */
  newConversation: boolean;
  via: 'composer' | 'dictation' | 'follow_up';
  attachments: number;
};

type SendOptions = {
  attachments?: ConversationAttachment[];
  via?: SentQuestion['via'];
};

/**
 * One conversation as the user has it open: the saved messages with the
 * running answer merged in, the composer's draft and quote, and sending,
 * editing, dictating and cancelling.
 */
export function useConversationSession(
  options: ConversationSessionOptions = {},
) {
  const {
    organizationId,
    workspaceId,
    documentContext,
    requireDocumentSources,
    attachments,
  } = options;
  const { t } = useTranslation('chatKit');
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [conversationId, setConversationId] = useState<string | null>(
    options.conversationId ?? null,
  );
  const [savedMessages, setSavedMessages] = useState<
    ConversationStreamMessage[]
  >(options.messages ?? []);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [quote, setQuote] = useState<string | null>(null);
  const [liveQuestion, setLiveQuestion] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setConversationId(options.conversationId ?? null);
  }, [options.conversationId]);
  useEffect(() => {
    setSavedMessages(options.messages ?? []);
  }, [options.messages]);

  const streams = useOpenAIConversationStreams();
  const stream = useMemo(() => {
    const byConversation = conversationId ? streams.get(conversationId) : null;
    if (byConversation) return byConversation;
    // A new conversation's stream is keyed by its request until named.
    for (const candidate of streams.values()) {
      if (candidate.requestId === requestId) return candidate;
    }
    return null;
  }, [conversationId, requestId, streams]);

  useEffect(() => {
    if (!stream?.serverConversationId || conversationId) return;
    setConversationId(stream.serverConversationId);
  }, [conversationId, stream?.serverConversationId]);

  // The manager keeps only the latest answer of a conversation; a stopped one
  // joins the saved messages before a follow-up replaces it.
  const committedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!stream?.message || stream.isStreaming) return;
    if (stream.error?.kind === 'rejected') return;
    const key = `${stream.requestId}:${stream.completedAt ?? 'stopped'}`;
    if (committedRef.current === key) return;
    committedRef.current = key;
    setSavedMessages((current) => mergeStreamMessage(current, stream));
  }, [stream]);

  const lostConnectionRef = useRef<string | null>(null);
  useEffect(() => {
    if (stream?.error?.kind !== 'connectionLost') return;
    if (lostConnectionRef.current === stream.requestId) return;
    lostConnectionRef.current = stream.requestId;
    toast.error(stream.error.message ?? t('connectionLost'));
  }, [stream?.error, stream?.requestId, t]);

  const goneRef = useRef<string | null>(null);
  useEffect(() => {
    if (!stream?.streamGone || goneRef.current === stream.requestId) return;
    goneRef.current = stream.requestId;
    optionsRef.current.onStreamGone?.(
      stream.serverConversationId ?? conversationId,
    );
  }, [
    conversationId,
    stream?.serverConversationId,
    stream?.streamGone,
    stream?.requestId,
  ]);

  const isStreaming = Boolean(stream?.isStreaming);
  const refused = stream?.error?.kind === 'rejected';

  const messages = useMemo<ConversationViewMessage[]>(() => {
    const merged = refused
      ? savedMessages
      : mergeStreamMessage(savedMessages, stream);
    return liveQuestion === null
      ? merged
      : [
          ...merged,
          { id: 'dictation', question: liveQuestion, dictating: true },
        ];
  }, [liveQuestion, refused, savedMessages, stream]);

  const start = useCallback(
    (
      question: string,
      extra: {
        replaceMessageId?: string;
        attachments?: ConversationAttachment[];
      },
      sendConversationId: string | null,
    ) => {
      const id = crypto.randomUUID();
      setRequestId(id);
      return openaiConversationStreamManager.start({
        conversationId: sendConversationId ?? undefined,
        organizationId,
        workspaceId,
        requestId: id,
        initialQuestion: question,
        replaceMessageId: extra.replaceMessageId,
        documentContext,
        requireDocumentSources,
        attachments: extra.attachments,
      });
    },
    [documentContext, organizationId, requireDocumentSources, workspaceId],
  );

  const reportSendError = useCallback(
    (error: unknown, question: string) => {
      const onSendError = optionsRef.current.onSendError;
      if (onSendError) onSendError(error, question);
      else toast.error(getApiErrorMessage(error, t('messageCouldNotBeSent')));
    },
    [t],
  );

  /**
   * Asks a question as it is; resolves with the conversation once the API
   * names it. A refused question goes back into the composer.
   */
  const send = useCallback(
    async (rawQuestion: string, sendOptions: SendOptions = {}) => {
      const question = rawQuestion.trim();
      if (!question || isStreaming) return undefined;
      const files = sendOptions.attachments ?? [];
      if (files.length) attachments?.clear();
      try {
        const sent = await start(
          question,
          { attachments: files },
          conversationId ??
            (await optionsRef.current.conversationFor?.()) ??
            null,
        );
        optionsRef.current.onSent?.({
          newConversation: !conversationId,
          via: sendOptions.via ?? 'follow_up',
          attachments: files.length,
        });
        return sent;
      } catch (error) {
        if (files.length) attachments?.restore(files);
        setDraft(question);
        reportSendError(error, question);
        return undefined;
      }
    },
    [attachments, conversationId, isStreaming, reportSendError, start],
  );

  /** The composer's question, under the quoted passage, with its files. */
  const submit = useCallback(() => {
    if (!draft.trim() || isStreaming) return Promise.resolve(undefined);
    // Uploads without an ID and known failures still block sending.
    if (attachments && !attachments.canSend) return Promise.resolve(undefined);
    const question = quote ? `${quotePassage(quote)}${draft}` : draft;
    setDraft('');
    setQuote(null);
    return send(question, {
      attachments: attachments?.sendableAttachments,
      via: 'composer',
    });
  }, [attachments, draft, isStreaming, quote, send]);

  /** The input's dictation: shown while spoken, sent once finished. */
  const dictate = useCallback(
    (text: string, final: boolean) => {
      if (!final) {
        setLiveQuestion(text);
        return;
      }
      setLiveQuestion(null);
      if (!text.trim()) return;
      if (isStreaming || (attachments && !attachments.canSend)) {
        // Keep the text when another answer, upload, or failed file blocks it.
        setDraft(text);
        if (attachments && !attachments.canSend) {
          toast.info(
            attachments.items.some((item) => item.state === 'uploading')
              ? t('attachments.waitForUpload')
              : t('attachments.removeFailed'),
          );
        }
        return;
      }
      const question = quote ? `${quotePassage(quote)}${text}` : text;
      setQuote(null);
      void send(question, {
        attachments: attachments?.sendableAttachments,
        via: 'dictation',
      });
    },
    [attachments, isStreaming, quote, send, t],
  );

  /** Answers the last question again, as edited. */
  const edit = useCallback(
    async (messageId: string, rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question || isStreaming) return;
      try {
        await start(question, { replaceMessageId: messageId }, conversationId);
      } catch (error) {
        reportSendError(error, question);
      }
    },
    [conversationId, isStreaming, reportSendError, start],
  );

  /** Picks up an answer the API is still streaming, e.g. after a reload. */
  const resume = useCallback(
    (
      streamingRequestId: string,
      resumeOptions: { replaceMessageId?: string; question?: string } = {},
    ) => {
      if (!conversationId) return;
      setRequestId(streamingRequestId);
      openaiConversationStreamManager
        .start({
          conversationId,
          organizationId,
          workspaceId,
          requestId: streamingRequestId,
          replaceMessageId: resumeOptions.replaceMessageId,
          initialQuestion: resumeOptions.replaceMessageId
            ? undefined
            : resumeOptions.question,
          reconnect: true,
        })
        .catch((error) =>
          toast.error(getApiErrorMessage(error, t('connectionLost'))),
        );
    },
    [conversationId, organizationId, t, workspaceId],
  );

  const cancel = useCallback(async () => {
    if (!stream) return;
    try {
      await openaiConversationStreamManager.cancel(stream.conversationId);
    } catch (error) {
      toast.error(getApiErrorMessage(error, t('cancelFailed')));
    }
  }, [stream, t]);

  /** Quotes a passage of an answer above the next question. */
  const askAbout = useCallback((passage: string) => {
    setQuote(passage);
    requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
  }, []);

  /** Starts a new conversation in place. */
  const reset = useCallback(() => {
    setConversationId(null);
    setRequestId(null);
    setSavedMessages([]);
    setDraft('');
    setQuote(null);
    attachments?.clear();
    inputRef.current?.focus();
  }, [attachments]);

  const status = stream?.statusKey
    ? t(stream.statusKey)
    : (stream?.statusMessage ?? null);

  return {
    conversationId,
    messages,
    stream,
    status,
    isStreaming,
    isCancelling: Boolean(stream?.isCancelling),
    draft,
    setDraft,
    quote,
    setQuote,
    inputRef: inputRef as RefObject<HTMLTextAreaElement>,
    send,
    submit,
    dictate,
    edit,
    resume,
    cancel,
    askAbout,
    reset,
    /** The props a `ConversationComponent` shows the session with. */
    view: {
      messages,
      statusMessage: status,
      statusTimings: stream?.statusTimings ?? null,
      isSending: isStreaming,
      traceEventsByMessageId: stream?.traceEventsByMessageId ?? EMPTY,
      outputBlocksByMessageId: stream?.outputBlocksByMessageId ?? EMPTY,
      followUpQuestions: stream?.followUpQuestions ?? NONE,
      clarificationQuestions: stream?.clarificationQuestions ?? NONE,
      // Brings a new question to the top while it is answered.
      scrollToMessageId: isStreaming ? (stream?.message?.id ?? null) : null,
      onFollowUpQuestion: send,
      onAskAboutPassage: askAbout,
    },
    /** The props a `ConversationInput` edits the session's draft with. */
    input: {
      ref: inputRef,
      message: draft,
      conversationId,
      messageHistory: messages
        .filter((message) => !('dictating' in message))
        .map((message) => message.question),
      setMessage: setDraft,
      handleSendMessage: () => void submit(),
      quote,
      onRemoveQuote: () => setQuote(null),
      onDictation: dictate,
      isGenerating: isStreaming,
      isCancelling: Boolean(stream?.isCancelling),
      handleCancel: () => void cancel(),
      attachments: attachments?.items,
      onAddFiles: attachments?.addFiles,
      onRemoveAttachment: attachments?.remove,
    },
  };
}

export type ConversationSession = ReturnType<typeof useConversationSession>;

const EMPTY = {} as Record<string, never>;
const NONE: never[] = [];

export type { OpenAIConversationStreamState };
