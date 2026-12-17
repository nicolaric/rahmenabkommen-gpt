import {
  type ClarificationQuestion,
  type StreamTimings,
  type StreamTraceEvent,
  type SuggestedAction,
} from '@yeos/data-access/api';
import {
  Button,
  MessageScrollerContent,
  MessageScrollerItem,
  useMessageScroller,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@yeos/shared/ui';
import {
  ArrowDownRight,
  Check,
  Clock3,
  Copy,
  Pencil,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import * as React from 'react';
import {
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { trackAppEvent } from '@yeos/utils';
import { Link } from 'react-router';
import Markdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { useCitedFiles } from '../hooks/use-cited-files';
import { useCopyToClipboard } from '../hooks/use-copy-to-clipboard';
import { useMessageFeedback } from '../hooks/use-message-feedback';
import type { ConversationViewMessage } from '../session/use-conversation-session';
import type {
  ConversationOutputBlock,
  ConversationStreamMessage,
} from '../streams/stream-state';
import { BlockLabelsProvider } from './block-labels';
import { CitationViewerProvider, useCitationViewer } from './citation-viewer';
import { ClarificationForm } from './clarification-form';
import { ConversationDocumentCard } from './conversation-document-card';
import { ConversationGeneratedAttachment } from './conversation-generated-attachment';
import {
  apiDeltosSource,
  ConversationDeltosCard,
  ConversationDeltosDraftCard,
  DeltosPanelProvider,
  useDeltosMessageScroller,
  type OpenDeltos,
  type DeltosSource,
} from './deltos-panel';
import { PersonAvatar } from './person-avatar';
import { toFallbackMarkdown } from './generative-ui/parse';
import { MessageContent } from './message-content';
import {
  PassageAskButton,
  QuoteCard,
  splitQuotedQuestion,
} from './passage-ask-button';
import { LiveQuestionBubble } from './live-question-bubble';
import { ConversationAttachmentChip } from './conversation-attachment-card';
import { rehypeAgentMentions } from './agent-mention';
import { SourcesModal } from './source-sheet';
import { ThinkingPanel } from './thinking-panel';
import { useMarkdownComponents } from './use-markdown-components';
import { buildThinkingPanels } from './thinking-placement';
import { createThinkingStepTools, formatTiming } from './thinking-steps';

const interactiveTargetSelector =
  'button, a, input, textarea, select, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="textbox"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="combobox"], [role="slider"], [role="spinbutton"], [tabindex]:not([tabindex="-1"])';

const getInteractiveTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;

  return target.closest(interactiveTargetSelector);
};

const isBrainCitation = (citation: any) =>
  citation?.source_type === 'brain_signal' ||
  citation?.source_type === 'brain_claim' ||
  citation?.entry_kind === 'signal' ||
  citation?.entry_kind === 'claim';

const isWorkingRuleCitation = (citation: any) =>
  citation?.source_type === 'working_rule';

/** Brain's own entries and the working rules the answer names, as sent. */
const getInternalCitations = (message: any): any[] => {
  const explicit = Array.isArray(message?.brain_citations)
    ? message.brain_citations
    : [];
  if (explicit.length > 0) return explicit;

  return Array.isArray(message?.citations)
    ? message.citations.filter(
        (citation: any) =>
          isBrainCitation(citation) || isWorkingRuleCitation(citation),
      )
    : [];
};

const getBrainCitations = (message: any): any[] =>
  getInternalCitations(message).filter(
    (citation) => !isWorkingRuleCitation(citation),
  );

const getWorkingRuleCitations = (message: any): any[] =>
  getInternalCitations(message).filter(isWorkingRuleCitation);

const getMessageCitations = (message: any): any[] => {
  const citations = Array.isArray(message?.citations) ? message.citations : [];
  const brainCitations = getInternalCitations(message);
  const existingRefs = new Set(
    citations
      .map((citation: any) => citation?.display_ref)
      .filter((ref: unknown): ref is string => typeof ref === 'string'),
  );

  return [
    ...citations,
    ...brainCitations.filter(
      (citation) => !existingRefs.has(citation?.display_ref),
    ),
  ];
};

function ToolCallCard({ block }: { block: any }) {
  const details = block.args ?? block.result;
  const detailsText =
    details == null
      ? null
      : typeof details === 'string'
        ? details
        : JSON.stringify(details, null, 2);

  return (
    <details className="not-prose my-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium text-slate-700 dark:text-slate-200">
        <span>{block.name}</span>
        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
          {block.status}
        </span>
      </summary>
      {block.summary && (
        <p className="mt-2 text-slate-600 dark:text-slate-300">
          {block.summary}
        </p>
      )}
      {detailsText && (
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-black/5 p-2 text-xs text-slate-600 dark:bg-black/20 dark:text-slate-300">
          {detailsText}
        </pre>
      )}
    </details>
  );
}

export type ConversationProps = {
  messages: ConversationViewMessage[];
  /** The saved conversation; its deltos open beside the chat only with it. */
  conversationId?: string;
  /** Where deltos are read from instead of the API (a shared chat's snapshot). */
  deltosSource?: DeltosSource;
  /** A link that opens this conversation at a deltos's version. */
  deltosLink?: (deltosId: string, version: number) => string | null;
  /** The deltos to open when the conversation shows, e.g. from a link. */
  openDeltos?: OpenDeltos | null;
  /** The scope cited files, pictures and ratings are fetched in. */
  organizationId?: string;
  workspaceId?: string;
  /** The stream's status line for the latest answer while it is written. */
  statusMessage?: string | null;
  statusTimings?: StreamTimings | null;
  /** An answer is on its way: the latest turn is still being written. */
  isSending?: boolean;
  traceEventsByMessageId?: Record<string, StreamTraceEvent[]>;
  outputBlocksByMessageId?: Record<string, ConversationOutputBlock[]>;
  /** Suggested next questions under the finished latest answer. */
  followUpQuestions?: string[];
  /** Questions the agent asked back, under the finished latest answer. */
  clarificationQuestions?: ClarificationQuestion[];
  agentNameById?: Record<string, string>;
  /** Brings this message to the top once it is the latest. */
  scrollToMessageId?: string | null;
  /** Leaves out the bare "working" status rows (embedded conversations). */
  hideWorkingStatus?: boolean;
  showSources?: boolean;
  /** Read-only views (a shared chat) have nobody to send a rating for. */
  hideRating?: boolean;
  /**
   * Offers "Add to documents" on files an answer generated. Set for viewers
   * who may upload documents to the organization.
   */
  canSaveGeneratedDocuments?: boolean;
  /**
   * The last turn fills the viewport so a new question can scroll to the top
   * while it is answered; a read-only view has no new questions.
   */
  fillLastMessage?: boolean;
  /** Edits or regenerates the latest question; without it neither is offered. */
  onEditLastMessage?: (messageId: string, question: string) => void;
  onFollowUpQuestion?: (question: string) => void;
  onAskAboutPassage?: (passage: string) => void;
  /** Where a suggested action leads; actions without a link are not shown. */
  suggestedActionHref?: (action: SuggestedAction) => string | null;
  /** App content under the finished latest answer. */
  latestAnswerFooter?: React.ReactNode;
  /** An app-rendered message shown in place of its question and answer. */
  renderMessage?: (message: ConversationStreamMessage) => React.ReactNode;
  /** App content under an answer, e.g. the card of the task it saved. */
  messageFooter?: (message: ConversationStreamMessage) => React.ReactNode;
};

/**
 * One turn in the scroller. The trailing turn reserves a full viewport of
 * room so its question can reach the top of the scroller; `80vh` is only the
 * fallback for the first render, before the measurement lands.
 */
function ConversationTurn({
  messageId,
  index,
  count,
  fill,
  viewportHeight,
  anchorLabel,
  gap = true,
  children,
}: {
  messageId: string;
  index: number;
  count: number;
  fill: boolean;
  viewportHeight?: number | null;
  /** The question new turns scroll to; turns without one are no anchor. */
  anchorLabel?: string;
  gap?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('chatKit');
  return (
    <MessageScrollerItem
      messageId={messageId}
      scrollAnchor={anchorLabel !== undefined}
      anchorLabel={anchorLabel ?? ''}
      role="article"
      aria-label={t('turns.message', { index: index + 1, count })}
      className={`flex w-full min-w-0 flex-col ${gap ? 'gap-2 ' : ''}rounded-xl ${fill ? 'min-h-[80vh] scroll-mt-4' : 'min-h-0'}`}
      style={fill && viewportHeight ? { minHeight: viewportHeight } : undefined}
    >
      {children}
    </MessageScrollerItem>
  );
}

/** A conversation's turns: each question with its answer, sources and actions. */
export function ConversationComponent(props: ConversationProps) {
  const {
    conversationId,
    organizationId,
    workspaceId,
    deltosSource,
    deltosLink,
    openDeltos,
  } = props;
  const source = React.useMemo(
    () =>
      deltosSource ??
      (conversationId
        ? apiDeltosSource(conversationId, organizationId, workspaceId)
        : undefined),
    [deltosSource, conversationId, organizationId, workspaceId],
  );
  return (
    <CitationViewerProvider>
      <DeltosPanelProvider
        source={source}
        organizationId={props.organizationId}
        workspaceId={props.workspaceId}
        messages={props.messages}
        onAskAboutPassage={props.onAskAboutPassage}
        linkFor={deltosLink}
        initial={openDeltos}
      >
        <ConversationTurns {...props} />
      </DeltosPanelProvider>
    </CitationViewerProvider>
  );
}

function ConversationTurns({
  messages,
  scrollToMessageId,
  hideWorkingStatus = false,
  statusMessage,
  statusTimings,
  organizationId,
  workspaceId,
  isSending = false,
  traceEventsByMessageId = {},
  outputBlocksByMessageId = {},
  agentNameById,
  onEditLastMessage,
  showSources = true,
  followUpQuestions = [],
  clarificationQuestions = [],
  onFollowUpQuestion,
  onAskAboutPassage,
  suggestedActionHref,
  latestAnswerFooter,
  renderMessage,
  messageFooter,
  hideRating = false,
  canSaveGeneratedDocuments = false,
  fillLastMessage = true,
}: ConversationProps) {
  // Start at 0 rather than the initial message count: a host may mount
  // this component only once the first question exists (its empty state is a
  // separate tree), so seeding with the mount-time count would make that first
  // question look like pre-existing history and skip the scroll. Mounting with
  // messages already present but nothing being sent still can't scroll - the
  // `isSending` guard below holds it back.
  const prevMessageCountRef = useRef(0);
  const pendingScrollRef = useRef(false);
  const handledScrollToMessageIdRef = useRef<string | null>(null);
  const messagePartRefs = useRef<Array<HTMLDivElement | null>>([]);
  const { holdScrollPosition, scrollToAnchor, viewportHeight } =
    useMessageScroller();
  useDeltosMessageScroller(scrollToAnchor);
  const { t } = useTranslation('chatKit');
  const citationViewer = useCitationViewer();
  const viewerOpenRef = useRef(false);
  viewerOpenRef.current = citationViewer.isOpen;
  const feedback = useMessageFeedback({ organizationId, workspaceId });
  const clipboard = useCopyToClipboard();

  const citedFileIds = React.useMemo(
    () =>
      messages.flatMap((message) =>
        'dictating' in message
          ? []
          : [
              ...[...(message.sources ?? []), ...(message.citations ?? [])]
                .map((source) => source?.file_id)
                .filter(
                  (id): id is string => typeof id === 'string' && id.length > 0,
                ),
              ...(message.document_context?.scope === 'selected'
                ? message.document_context.document_ids
                : []),
            ],
      ),
    [messages],
  );
  const { files: fileMetadata } = useCitedFiles(citedFileIds, {
    organizationId,
    workspaceId,
  });

  const agentBadgePalette = [
    'bg-sky-100 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:ring-sky-500/30',
    'bg-emerald-100 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-500/30',
    'bg-amber-100 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30',
    'bg-rose-100 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-500/30',
    'bg-indigo-100 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-200 dark:ring-indigo-500/30',
    'bg-teal-100 text-teal-700 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-200 dark:ring-teal-500/30',
    'bg-orange-100 text-orange-700 ring-orange-200 dark:bg-orange-500/10 dark:text-orange-200 dark:ring-orange-500/30',
    'bg-fuchsia-100 text-fuchsia-700 ring-fuchsia-200 dark:bg-fuchsia-500/10 dark:text-fuchsia-200 dark:ring-fuchsia-500/30',
  ];

  const hashAgentId = (value: string) => {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
    }
    return hash;
  };

  const getAgentBadgeClass = (agentId: string) => {
    if (!agentId) return agentBadgePalette[0];
    const index = hashAgentId(agentId) % agentBadgePalette.length;
    return agentBadgePalette[index];
  };

  const getAgentLabel = (message: any) => {
    const agentId = message?.agent_id;
    if (!agentId) return null;
    const name = message?.agent_name || agentNameById?.[agentId];
    if (name) return name;
    return `Agent ${agentId.slice(0, 8)}`;
  };

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editedQuestion, setEditedQuestion] = useState('');
  const latestMessageId = messages?.[messages.length - 1]?.id;

  useEffect(() => {
    setEditingMessageId(null);
    setEditedQuestion('');
  }, [latestMessageId]);

  useEffect(() => {
    const count = messages?.length ?? 0;
    const grew = count > prevMessageCountRef.current;
    const latestMessageId = messages?.[count - 1]?.id;
    const explicitScrollIsReady =
      Boolean(scrollToMessageId) &&
      latestMessageId === scrollToMessageId &&
      handledScrollToMessageIdRef.current !== scrollToMessageId;
    prevMessageCountRef.current = count;

    // Most consumers can infer a newly submitted question from history
    // growing while streaming starts. Consumers that own local history can
    // provide the request/message id explicitly so subscription batching
    // cannot hide that transition.
    if (grew) {
      pendingScrollRef.current = true;
    }
    if (explicitScrollIsReady) {
      handledScrollToMessageIdRef.current = scrollToMessageId;
    }

    if (!explicitScrollIsReady && (!pendingScrollRef.current || !isSending)) {
      return;
    }
    pendingScrollRef.current = false;

    // Pin the new question near the top of the viewport instead of letting
    // it stay at the bottom. Without this, the streaming answer's own
    // content mutations trigger the scroller's stick-to-bottom behavior on
    // every chunk, which wins the race against this smooth scroll and snaps
    // the view straight back down before it can finish.
    holdScrollPosition();
    // Scroll the message viewport itself rather than letting scrollIntoView
    // pick a scrollable ancestor: which ancestor that is depends on how the
    // embedding page is laid out. scrollToAnchor always targets the viewport
    // and lands the turn just below its top edge.
    if (latestMessageId) scrollToAnchor(latestMessageId);
  }, [
    messages,
    isSending,
    scrollToMessageId,
    holdScrollPosition,
    scrollToAnchor,
  ]);

  const isNestedInteractiveTarget = (
    target: EventTarget | null,
    currentTarget: HTMLDivElement,
  ) => {
    const interactiveElement = getInteractiveTarget(target);

    return Boolean(interactiveElement && interactiveElement !== currentTarget);
  };

  const scrollMessagePartToStart = (element: HTMLDivElement | null) => {
    element?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const focusMessagePartAtIndex = (index: number) => {
    const element = messagePartRefs.current[index];
    element?.focus({ preventScroll: true });
    scrollMessagePartToStart(element ?? null);
  };

  // Arrow keys from outside the turns step into the first or last one.
  const handleDocumentKeyDown = useEffectEvent(
    (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      // An open viewer pages with the arrow keys.
      if (viewerOpenRef.current) return;

      const messagePartElements = messagePartRefs.current.filter(Boolean);
      if (!messagePartElements.length) return;

      const activeElement = document.activeElement;
      const focusIsInsideMessagePart = messagePartElements.some(
        (messagePartElement) =>
          messagePartElement === activeElement ||
          (activeElement instanceof Node &&
            messagePartElement?.contains(activeElement)),
      );

      if (focusIsInsideMessagePart || getInteractiveTarget(event.target))
        return;

      event.preventDefault();
      if (event.key === 'ArrowDown') {
        focusMessagePartAtIndex(0);
      } else {
        focusMessagePartAtIndex(messagePartElements.length - 1);
      }
    },
  );

  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) =>
      handleDocumentKeyDown(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  const handleMessagePartKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
    partIndex: number,
  ) => {
    if (isNestedInteractiveTarget(event.target, event.currentTarget)) return;

    const maxPartIndex = messages.length * 2 - 1;

    if (event.key === 'ArrowDown' && partIndex < maxPartIndex) {
      event.preventDefault();
      focusMessagePartAtIndex(partIndex + 1);
    }

    if (event.key === 'ArrowUp' && partIndex > 0) {
      event.preventDefault();
      focusMessagePartAtIndex(partIndex - 1);
    }
  };

  const { buildThinkingSteps, isHiddenWorkingStep } = createThinkingStepTools(
    t,
    { hideWorkingStatus },
  );

  const getMarkdownComponents = useMarkdownComponents({
    organizationId,
    workspaceId,
    files: fileMetadata,
  });

  return (
    <BlockLabelsProvider
      ask={onFollowUpQuestion && !isSending ? onFollowUpQuestion : undefined}
    >
      <MessageScrollerContent className="mx-auto w-full max-w-4xl grow min-w-0 gap-6 bg-background p-4 dark:bg-[#0a0a0a]">
        {messages.map((viewMessage, index) => {
          const isLast = index === messages.length - 1;
          const turn = {
            index,
            count: messages.length,
            fill: isLast && fillLastMessage,
            viewportHeight,
          };
          if ('dictating' in viewMessage) {
            /* The question the user is still talking: only its bubble, which
               is replaced by the sent question once they stop. */
            return (
              <ConversationTurn
                key={viewMessage.id}
                messageId={viewMessage.id}
                anchorLabel={viewMessage.question}
                {...turn}
              >
                <LiveQuestionBubble text={viewMessage.question} />
              </ConversationTurn>
            );
          }
          /* App-rendered messages, e.g. the short notes a task posts where
             it was set up: shown in place of the question and answer. */
          const msg = viewMessage;
          const customMessage = renderMessage?.(msg);
          if (customMessage) {
            return (
              <ConversationTurn
                key={msg.id}
                messageId={msg.id}
                gap={false}
                {...turn}
              >
                {customMessage}
              </ConversationTurn>
            );
          }
          const brainSources = getBrainCitations(msg);
          const ruleSources = getWorkingRuleCitations(msg);
          const resolvedCitations = getMessageCitations(msg);
          // `undefined` tells the citation renderer the list may still arrive.
          const messageCitations =
            resolvedCitations.length === 0 && isLast && isSending
              ? undefined
              : resolvedCitations;
          const hasSources =
            (msg.sources && msg.sources.length > 0) ||
            brainSources.length > 0 ||
            ruleSources.length > 0;
          const traceEvents = traceEventsByMessageId[msg.id] ?? [];
          const statuses = traceEvents.filter(
            (event) => event.type === 'status',
          );
          const latestStatus = statuses[statuses.length - 1];
          const waitingForAttachments =
            isLast &&
            isSending &&
            latestStatus?.status === 'waiting_for_attachments';
          const streamedToolWebTraces = [
            ...traceEvents
              .filter((event: any) => event.type === 'webfetch_info')
              .map((event: any) => ({
                kind: 'web' as const,
                url: event.url,
                bytes: event.bytes,
                status: event.status,
                content_type: event.content_type,
                request_preview: event.request_preview,
                response_preview: event.response_preview,
              })),
            ...traceEvents
              .filter((event: any) => event.type === 'external_tool_info')
              .map((event: any) => ({
                kind: 'tool' as const,
                tool_name: event.tool_name,
                url: event.url,
                status: event.status,
                bytes: event.bytes,
                request_preview: event.request_preview,
                response_preview: event.response_preview,
              })),
          ];
          const toolWebTraces =
            msg.tool_web_traces && msg.tool_web_traces.length > 0
              ? msg.tool_web_traces
              : streamedToolWebTraces;
          const hasToolWebTraces = toolWebTraces && toolWebTraces.length > 0;
          const hasTrace = traceEvents.length > 0;
          const statusTraceEvents = traceEvents.filter(
            (event: any) => event.type === 'status' && event.timings,
          );
          const latestTraceTimings = statusTraceEvents.length
            ? statusTraceEvents[statusTraceEvents.length - 1].timings
            : null;
          const messageTimings =
            isLast && statusTimings ? statusTimings : latestTraceTimings;
          const currentRating = feedback.ratingOf(msg);
          const currentFeedbackText = feedback.feedbackTextOf(msg);
          const isFeedbackEditorOpen = feedback.isEditorOpen(msg);
          const feedbackDraft = feedback.draftOf(msg);
          const isSubmittingFeedback = feedback.isSubmitting(msg);
          const questionCopyKey = `question:${msg.id}`;
          const responseCopyKey = `response:${msg.id}`;
          const messageDocumentContext = msg.document_context;
          const explicitContextItems =
            messageDocumentContext?.scope === 'selected'
              ? (messageDocumentContext.document_ids ?? []).map(
                  (id: string) => {
                    const fileType = fileMetadata[id]?.fileType;
                    return {
                      value: id,
                      label: fileMetadata[id]?.name ?? id,
                      description: fileType
                        ? String(fileType).toUpperCase()
                        : t('documentContext.document'),
                      kind: 'document' as const,
                    };
                  },
                )
              : messageDocumentContext?.scope === 'tagged'
                ? (messageDocumentContext.document_tags ?? []).map(
                    (tag: string) => ({
                      value: tag,
                      label: tag,
                      description: t('documentContext.tag'),
                      kind: 'tag' as const,
                    }),
                  )
                : [];
          const suggestedActions = (msg.suggested_actions ?? []).flatMap(
            (action) => {
              const href = suggestedActionHref?.(action);
              return href ? [{ ...action, href }] : [];
            },
          );
          const outputBlocks = outputBlocksByMessageId[msg.id] ?? [];
          const currentThinkingSteps = buildThinkingSteps(traceEvents).filter(
            (step) => !isHiddenWorkingStep(step),
          );
          const {
            panels: mergedThinkingPanels,
            hasInterleavedThinking,
            lastThinkingGroupId,
          } = buildThinkingPanels(traceEvents, outputBlocks);
          const renderThinkingPanel = (
            events: any[],
            panelKey: string,
            isActive: boolean,
          ) => (
            <ThinkingPanel
              panelKey={panelKey}
              events={events}
              traceEvents={traceEvents}
              isActive={isActive}
              isSending={isSending}
              fallbackElapsed={messageTimings?.response_time ?? null}
              hideWorkingStatus={hideWorkingStatus}
            />
          );
          const canEditQuestion =
            isLast && onEditLastMessage && !isSending && !statusMessage;
          const isEditingQuestion = editingMessageId === msg.id;
          // A passage asked about is shown as a quote card above the question.
          const quotedQuestion = splitQuotedQuestion(msg.question ?? '');
          const questionPartIndex = index * 2;
          const responsePartIndex = questionPartIndex + 1;
          const focusablePartClassName =
            'transition-all duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-300 focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:focus-visible:ring-gray-700';
          return (
            <ConversationTurn
              key={msg.renderKey ?? msg.id}
              messageId={msg.id}
              anchorLabel={msg.question || undefined}
              {...turn}
            >
              <div
                ref={(element) => {
                  messagePartRefs.current[questionPartIndex] = element;
                }}
                tabIndex={0}
                aria-label={t('turns.question', {
                  index: index + 1,
                  count: messages.length,
                })}
                onKeyDown={(event) =>
                  handleMessagePartKeyDown(event, questionPartIndex)
                }
                className={
                  msg.question
                    ? `group/question mx-0 flex min-w-0 max-w-full flex-col items-end gap-1 self-end rounded-lg sm:mx-2 ${focusablePartClassName}`
                    : 'hidden'
                }
              >
                {msg.author_name ? (
                  /* Shared conversations: several members ask here. */
                  <span className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                    <PersonAvatar name={msg.author_name} />
                    {msg.author_name}
                  </span>
                ) : null}
                {!isEditingQuestion && (msg.attachments?.length ?? 0) > 0 && (
                  /* Files sent with the question; not openable yet. */
                  <div
                    className="mt-1 flex max-w-[80%] flex-wrap justify-end gap-1.5"
                    data-testid="message-attachments"
                  >
                    {msg.attachments?.map((attachment: any) => (
                      <ConversationAttachmentChip
                        key={attachment.id}
                        name={attachment.name}
                        fileType={attachment.file_type}
                      />
                    ))}
                  </div>
                )}
                {!isEditingQuestion && explicitContextItems.length > 0 && (
                  <div
                    className="flex w-full flex-col items-end gap-1 empty:hidden rtl:items-start"
                    data-testid="message-document-context"
                  >
                    <div className="mt-1 flex max-w-[80%] flex-wrap justify-end gap-2">
                      {explicitContextItems.map((item: any) => (
                        <ConversationDocumentCard
                          key={item.value}
                          label={item.label}
                          description={item.description}
                          kind={item.kind}
                        />
                      ))}
                    </div>
                  </div>
                )}
                <div className="min-w-0 max-w-full rounded-l-xl rounded-t-xl rounded-br-sm border border-gray-200 bg-gray-100 p-2 dark:border-gray-800 dark:bg-gray-900">
                  {isEditingQuestion ? (
                    <div className="flex min-w-72 flex-col gap-2">
                      <textarea
                        value={editedQuestion}
                        onChange={(event) =>
                          setEditedQuestion(event.target.value)
                        }
                        className="min-h-24 resize-y rounded-md border border-gray-300 bg-background p-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring dark:border-gray-700"
                        aria-label={t('editQuestion.label')}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingMessageId(null);
                            setEditedQuestion('');
                          }}
                        >
                          {t('editQuestion.cancel')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!editedQuestion.trim()}
                          onClick={() => {
                            const nextQuestion = editedQuestion.trim();
                            if (!nextQuestion) return;
                            setEditingMessageId(null);
                            onEditLastMessage?.(msg.id, nextQuestion);
                          }}
                        >
                          {t('editQuestion.save')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {quotedQuestion.quote ? (
                        <QuoteCard
                          className="mb-2"
                          surfaceClassName="bg-white/70 dark:bg-white/5"
                          text={quotedQuestion.quote}
                        />
                      ) : null}
                      {/* A question reads in one color: headings and bold
                          text from pasted markdown keep the body color. */}
                      <div className="prose prose-neutral min-w-0 max-w-none break-words [overflow-wrap:anywhere] text-gray-900 prose-headings:text-inherit prose-strong:text-inherit dark:prose-invert dark:text-gray-100">
                        <Markdown
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex, rehypeAgentMentions]}
                          components={getMarkdownComponents()}
                        >
                          {quotedQuestion.question}
                        </Markdown>
                      </div>
                    </>
                  )}
                </div>
                {!isEditingQuestion ? (
                  <div className="flex gap-1 opacity-0 transition-opacity group-hover/question:opacity-100 focus-within:opacity-100">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-6 w-6 px-0"
                          disabled={!msg.question}
                          aria-label={
                            clipboard.isCopied(questionCopyKey)
                              ? t('actions.copied')
                              : t('actions.copyQuestion')
                          }
                          onClick={() =>
                            void clipboard.copy(msg.question, {
                              key: questionCopyKey,
                            })
                          }
                        >
                          {clipboard.isCopied(questionCopyKey) ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top" align="center">
                        {clipboard.isCopied(questionCopyKey)
                          ? t('actions.copied')
                          : t('actions.copyQuestion')}
                      </TooltipContent>
                    </Tooltip>
                    {canEditQuestion ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            className="h-6 w-6 px-0"
                            aria-label={t('editQuestion.label')}
                            onClick={() => {
                              setEditingMessageId(msg.id);
                              setEditedQuestion(msg.question ?? '');
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent side="top" align="center">
                          {t('editQuestion.label')}
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div
                ref={(element) => {
                  messagePartRefs.current[responsePartIndex] = element;
                }}
                tabIndex={0}
                aria-label={t('turns.response', {
                  index: index + 1,
                  count: messages.length,
                })}
                onKeyDown={(event) =>
                  handleMessagePartKeyDown(event, responsePartIndex)
                }
                className={`w-full min-w-0 self-start rounded-lg p-2 text-gray-800 dark:text-gray-200 ${focusablePartClassName}`}
              >
                <div
                  data-answer-text=""
                  className="prose prose-gray min-w-0 max-w-none break-words dark:prose-invert"
                >
                  {msg.agent_id ? (
                    <div className="mb-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${getAgentBadgeClass(
                          msg.agent_id,
                        )}`}
                        title={msg.agent_id}
                      >
                        {getAgentLabel(msg)}
                      </span>
                    </div>
                  ) : null}
                  {waitingForAttachments && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {t('state.waiting_for_attachments')}
                    </p>
                  )}
                  {!waitingForAttachments &&
                    !hasInterleavedThinking &&
                    isLast &&
                    (isSending || hasTrace) &&
                    (!hideWorkingStatus ||
                      currentThinkingSteps.length > 0 ||
                      // Until the first step or answer token arrives, show the
                      // bare "Thinking" loader so a send never looks idle.
                      (isSending &&
                        !msg.answer &&
                        outputBlocks.length === 0)) &&
                    renderThinkingPanel(
                      traceEvents,
                      `${msg.id}-thinking`,
                      true,
                    )}

                  {outputBlocks.length > 0 ? (
                    <div data-testid="interleaved-output-blocks">
                      {hasInterleavedThinking &&
                        mergedThinkingPanels
                          .filter(
                            ({ outputBlockIndex }) => outputBlockIndex == null,
                          )
                          .map((panel) => (
                            <React.Fragment key={panel.key}>
                              {renderThinkingPanel(
                                panel.events,
                                panel.key,
                                false,
                              )}
                            </React.Fragment>
                          ))}
                      {outputBlocks.map((block: any, blockIndex: number) => (
                        <React.Fragment key={block.id}>
                          {block.type === 'tool_call' ? (
                            <ToolCallCard block={block} />
                          ) : (
                            <MessageContent
                              content={block.text}
                              citations={messageCitations}
                              components={getMarkdownComponents(
                                messageCitations,
                              )}
                              citationContextVersion={fileMetadata}
                              organizationId={organizationId}
                              workspaceId={workspaceId}
                              messageId={msg.id}
                              streaming={
                                isLast &&
                                isSending &&
                                blockIndex === outputBlocks.length - 1
                              }
                            />
                          )}
                          {hasInterleavedThinking &&
                            mergedThinkingPanels
                              .filter(
                                ({ outputBlockIndex }) =>
                                  outputBlockIndex === blockIndex,
                              )
                              .map((panel) => (
                                <React.Fragment key={panel.key}>
                                  {renderThinkingPanel(
                                    panel.events,
                                    panel.key,
                                    panel.lastGroupId === lastThinkingGroupId &&
                                      blockIndex === outputBlocks.length - 1,
                                  )}
                                </React.Fragment>
                              ))}
                        </React.Fragment>
                      ))}
                    </div>
                  ) : (
                    <MessageContent
                      content={msg.answer ?? ''}
                      citations={messageCitations}
                      components={getMarkdownComponents(messageCitations)}
                      citationContextVersion={fileMetadata}
                      organizationId={organizationId}
                      workspaceId={workspaceId}
                      messageId={msg.id}
                      streaming={isLast && isSending}
                    />
                  )}

                  {Array.isArray(msg.generated_attachments) &&
                    msg.generated_attachments.length > 0 && (
                      <div
                        className="not-prose mt-4 space-y-2"
                        aria-label="Generated attachments"
                      >
                        {msg.generated_attachments.map((attachment: any) => (
                          <ConversationGeneratedAttachment
                            key={attachment.artifact_id}
                            organizationId={organizationId}
                            workspaceId={workspaceId}
                            attachment={attachment}
                            canSaveToDocuments={canSaveGeneratedDocuments}
                          />
                        ))}
                      </div>
                    )}

                  {((msg.deltos?.length ?? 0) > 0 ||
                    msg.deltos_drafts?.some((draft) => !draft.done)) && (
                    <div className="not-prose mt-4 space-y-2">
                      {(msg.deltos ?? []).map((deltos) => (
                        <ConversationDeltosCard
                          key={deltos.deltos_id}
                          deltos={deltos}
                        />
                      ))}
                      {/* A deltos the answer is still writing: its card
                          shows from the first words, to watch it grow. */}
                      {(msg.deltos_drafts ?? [])
                        .filter((draft) => !draft.done)
                        .map((draft) => (
                          <ConversationDeltosDraftCard
                            key={draft.tool_call_id}
                            draft={draft}
                          />
                        ))}
                    </div>
                  )}

                  {suggestedActions.length > 0 && (
                    <div className="not-prose mt-4 flex flex-wrap gap-2">
                      {suggestedActions.map((action) => (
                        <Button key={action.id} asChild variant="outline">
                          <Link
                            to={action.href}
                            onClick={() =>
                              trackAppEvent('suggested_action_clicked', {
                                action: action.id,
                              })
                            }
                          >
                            {action.label}
                          </Link>
                        </Button>
                      ))}
                    </div>
                  )}

                  {/* App-provided content that belongs to the answer, e.g. the
                      card of the task it saved: above the actions, so the
                      rating and regenerate row stays the answer's last line. */}
                  {!(isLast && isSending) && messageFooter?.(msg)}

                  {/* Ratings and sources, once the answer is complete. */}
                  <div className="mt-4 flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-700">
                    {!isLast ||
                    (msg.answer &&
                      msg.answer.trim().length > 0 &&
                      !isSending &&
                      !statusMessage) ? (
                      <div className="flex items-center gap-1">
                        {hideRating ? null : (
                          <>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  onClick={() => feedback.rateUp(msg)}
                                  variant="ghost"
                                  className="h-6 w-6 px-0"
                                  aria-label={t('actions.rateUp')}
                                >
                                  <ThumbsUp
                                    className={
                                      currentRating === 1
                                        ? ''
                                        : 'text-muted-foreground'
                                    }
                                  />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top" align="center">
                                {t('actions.rateUp')}
                              </TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  onClick={() => feedback.rateDown(msg)}
                                  variant="ghost"
                                  className="h-6 w-6 px-0"
                                  aria-label={t('actions.rateDown')}
                                >
                                  <ThumbsDown
                                    className={
                                      currentRating === -1
                                        ? ''
                                        : 'text-muted-foreground'
                                    }
                                  />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top" align="center">
                                {t('actions.rateDown')}
                              </TooltipContent>
                            </Tooltip>
                          </>
                        )}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              onClick={() =>
                                void clipboard.copy(
                                  msg.answer
                                    ? toFallbackMarkdown(msg.answer)
                                    : msg.answer,
                                  { key: responseCopyKey },
                                )
                              }
                              variant="ghost"
                              className="h-6 w-6 px-0"
                              disabled={!msg.answer}
                              aria-label={
                                clipboard.isCopied(responseCopyKey)
                                  ? t('actions.copied')
                                  : t('actions.copyResponse')
                              }
                            >
                              {clipboard.isCopied(responseCopyKey) ? (
                                <Check />
                              ) : (
                                <Copy className="text-muted-foreground" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top" align="center">
                            {clipboard.isCopied(responseCopyKey)
                              ? t('actions.copied')
                              : t('actions.copyResponse')}
                          </TooltipContent>
                        </Tooltip>
                        {canEditQuestion && msg.question?.trim() ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                onClick={() =>
                                  onEditLastMessage(msg.id, msg.question)
                                }
                                variant="ghost"
                                className="h-6 w-6 px-0"
                                aria-label={t('actions.regenerate')}
                              >
                                <RefreshCw className="text-muted-foreground" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="top" align="center">
                              {t('actions.regenerate')}
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                        {!isSending && !statusMessage && messageTimings && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                                aria-label={t('thinking.responseTiming')}
                              >
                                <Clock3 className="h-4 w-4" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" align="start">
                              <div className="font-mono">
                                {t('thinking.timeToFirstChunk')}:{' '}
                                {formatTiming(
                                  messageTimings.time_to_first_chunk,
                                )}
                                <br />
                                {t('thinking.timeToFirstToken')}:{' '}
                                {formatTiming(
                                  messageTimings.time_to_first_token,
                                )}
                                <br />
                                {t('thinking.responseTime')}:{' '}
                                {formatTiming(messageTimings.response_time)}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    ) : null}

                    {showSources && (hasSources || hasToolWebTraces) && (
                      <SourcesModal
                        sources={msg.sources}
                        brainSources={brainSources}
                        ruleSources={ruleSources}
                        toolWebTraces={toolWebTraces}
                        organizationId={organizationId}
                        workspaceId={workspaceId}
                      />
                    )}
                  </div>
                  {(isFeedbackEditorOpen || currentFeedbackText) && (
                    <div className="mt-2 max-w-xl animate-in fade-in slide-in-from-top-1 duration-200">
                      {isFeedbackEditorOpen ? (
                        <div className="rounded-lg border border-gray-200 bg-background p-2 shadow-sm dark:border-gray-800 dark:bg-gray-950">
                          <label
                            htmlFor={`feedback-${msg.id}`}
                            className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400"
                          >
                            {t('feedback.label')}
                          </label>
                          <textarea
                            id={`feedback-${msg.id}`}
                            value={feedbackDraft}
                            maxLength={2000}
                            onChange={(event) =>
                              feedback.setDraft(msg.id, event.target.value)
                            }
                            placeholder={t('feedback.placeholder')}
                            className="min-h-20 w-full resize-y rounded-md border border-gray-300 bg-background p-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring dark:border-gray-700"
                          />
                          <div className="mt-2 flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={feedback.closeEditor}
                            >
                              {t('feedback.cancel')}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isSubmittingFeedback}
                              onClick={() => void feedback.submitFeedback(msg)}
                            >
                              {t('feedback.submit')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p className="rounded-lg bg-gray-100 px-3 py-2 text-xs text-gray-600 dark:bg-gray-900 dark:text-gray-400">
                          <span className="font-medium text-gray-700 dark:text-gray-300">
                            {t('feedback.savedLabel')}
                          </span>{' '}
                          {currentFeedbackText}
                        </p>
                      )}
                    </div>
                  )}
                  {/* App-provided content under the finished latest answer,
                      e.g. approval requests of a paused automation run. */}
                  {isLast && !isSending && !statusMessage && latestAnswerFooter}
                  {/* Questions the agent asked back: like follow-ups, only
                      under the finished latest answer and never persisted.
                      The picks go out as an ordinary next message. */}
                  {isLast &&
                    !isSending &&
                    !statusMessage &&
                    onFollowUpQuestion &&
                    clarificationQuestions.length > 0 && (
                      <ClarificationForm
                        questions={clarificationQuestions}
                        onSubmit={onFollowUpQuestion}
                      />
                    )}
                  {/* Suggested next questions: only under the finished latest
                      answer, and never persisted, so a reload clears them. */}
                  {isLast &&
                    !isSending &&
                    !statusMessage &&
                    onFollowUpQuestion &&
                    followUpQuestions.length > 0 && (
                      <div
                        role="group"
                        aria-label={t('actions.followUpQuestions')}
                        className="mt-3 flex flex-col items-start gap-1 animate-in fade-in duration-500"
                      >
                        {followUpQuestions.map((question: string) => (
                          <button
                            key={question}
                            type="button"
                            onClick={() => onFollowUpQuestion(question)}
                            className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <ArrowDownRight
                              aria-hidden
                              className="size-4 shrink-0 opacity-60"
                            />
                            <span>{question}</span>
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            </ConversationTurn>
          );
        })}
      </MessageScrollerContent>
      {onAskAboutPassage ? (
        <PassageAskButton
          label={t('actions.askAboutPassage')}
          onAsk={onAskAboutPassage}
        />
      ) : null}
    </BlockLabelsProvider>
  );
}
