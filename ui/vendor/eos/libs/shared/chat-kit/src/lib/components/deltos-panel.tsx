import {
  createDeltosShares,
  deleteDeltosShare,
  deltosImageUrl,
  downloadDeltosPdf,
  getDeltosVersion,
  listDeltos,
  listDeltosShares,
  listGroupCandidatesClient,
  saveDeltosEdit,
  updateDeltosShare,
  type DeltosDraft,
  type DeltosSummary,
  type DeltosVersion,
  type DeltosVersionSummary,
  type MessageDeltos,
} from '@yeos/data-access/api';
import { Button } from '@yeos/shared/ui';
import { trackAppEvent } from '@yeos/utils';
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  FileText,
  Link2,
  Loader2,
  MessageSquareQuote,
  MessagesSquare,
  PanelRight,
  Pencil,
  Share2,
  X,
} from 'lucide-react';
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useCitedFiles } from '../hooks/use-cited-files';
import { CitationViewerProvider } from './citation-viewer';
import {
  MENU_ITEM_CLASS,
  MENU_SEPARATOR_CLASS,
  MENU_SURFACE_CLASS,
} from './document-context-picker';
import { type DeltosPdfDownload, useDeltosPdf } from './deltos-pdf';
import {
  DeltosShareDialog,
  type DeltosSharesSource,
} from './deltos-share-dialog';
import { plainDeltosText, withoutMarkers } from './deltos-excerpt';
import { DeltosSourceList } from './deltos-sources';
import { MessageContent } from './message-content';
import { PassageAskButton } from './passage-ask-button';
import { useMarkdownComponents } from './use-markdown-components';

// TipTap loads only when a member edits.
const DeltosEditor = lazy(() => import('./deltos-editor/deltos-editor'));

/**
 * deltos (always lowercase, singular and plural): lasting results of a
 * conversation beside the chat. A card under an answer opens the version that
 * answer made; the panel shows a document deltos as the chat shows an answer,
 * interactive blocks and sources included.
 */

/** Where the panel reads deltos from: the API, or a shared chat's snapshot. */
export type DeltosSource = {
  version: (deltosId: string, version: number) => Promise<DeltosVersion>;
  /** The deltos with its versions; undefined hides the version choice. */
  summary: (deltosId: string) => Promise<DeltosSummary | undefined>;
  /** Where a cited web or tool picture of a version is served, if anywhere. */
  imageUrl: (version: DeltosVersion, displayRef: string) => string | null;
  /**
   * Saves `title` as a new version of `body`; the new version's number.
   * Unset where the reader may not change the deltos.
   */
  rename?: (
    deltosId: string,
    baseVersion: number,
    title: string,
    body: string,
  ) => Promise<number>;
  /**
   * Saves a hand edit of `body` on `baseVersion`; `changed` is false when the
   * body was the same. Throws a 409 error when a newer version exists. Unset
   * where the reader may not change the deltos.
   */
  save?: (
    deltosId: string,
    baseVersion: number,
    body: string,
  ) => Promise<{ changed: boolean; version: number }>;
  /** The version's PDF; unset where none can be downloaded. */
  pdf?: DeltosPdfDownload;
  /** The version as a Word file; unset where none can be downloaded. */
  word?: DeltosPdfDownload;
  /** Manages who else may read the deltos; unset where the reader may not. */
  shares?: DeltosSharesSource;
};

/** A saved conversation's deltos, read through the API. */
export function apiDeltosSource(
  conversationId: string,
  organizationId?: string,
  workspaceId?: string,
): DeltosSource {
  const options = { workspaceId };
  return {
    version: (deltosId, version) =>
      getDeltosVersion(
        conversationId,
        deltosId,
        version,
        organizationId,
        options,
      ),
    summary: async (deltosId) =>
      (await listDeltos(conversationId, organizationId, options)).find(
        (item) => item.deltos_id === deltosId,
      ),
    imageUrl: (version, displayRef) =>
      deltosImageUrl(
        conversationId,
        version.deltos_id,
        version.version,
        displayRef,
        organizationId,
        options,
      ),
    rename: async (deltosId, baseVersion, title, body) =>
      (
        await saveDeltosEdit(
          conversationId,
          deltosId,
          { base_version: baseVersion, title, body },
          organizationId,
          options,
        )
      ).version,
    save: (deltosId, baseVersion, body) =>
      saveDeltosEdit(
        conversationId,
        deltosId,
        { base_version: baseVersion, body },
        organizationId,
        options,
      ),
    pdf: (deltosId, version) =>
      downloadDeltosPdf(
        conversationId,
        deltosId,
        version,
        organizationId,
        options,
      ),
    word: (deltosId, version) =>
      downloadDeltosPdf(
        conversationId,
        deltosId,
        version,
        organizationId,
        options,
        'docx',
      ),
    shares: {
      list: (deltosId) =>
        listDeltosShares(conversationId, deltosId, organizationId, options),
      create: (deltosId, request) =>
        createDeltosShares(
          conversationId,
          deltosId,
          request,
          organizationId,
          options,
        ),
      update: (deltosId, shareId, patch) =>
        updateDeltosShare(
          conversationId,
          deltosId,
          shareId,
          patch,
          organizationId,
          options,
        ),
      remove: (deltosId, shareId) =>
        deleteDeltosShare(
          conversationId,
          deltosId,
          shareId,
          organizationId,
          options,
        ),
      candidates: async () =>
        organizationId
          ? (await listGroupCandidatesClient(organizationId, options)).data
          : [],
      inWorkspace: Boolean(workspaceId),
    },
  };
}

export type OpenDeltos = { deltosId: string; version: number };

/** The text the composer quotes when a member changes a deltos in the chat. */
export function deltosQuote(
  title: string,
  version: number,
  passage?: string,
): string {
  const head = `deltos „${title}“ (v${version})`;
  return passage ? `${head}\n${passage}` : head;
}

/** The attribute that marks a deltos page's text for selections. */
const DELTOS_TEXT_ATTRIBUTE = 'data-deltos-text';

type MessageWithDeltos = {
  id: string;
  deltos?: unknown;
  deltos_drafts?: unknown;
};

function cardsOf(message: MessageWithDeltos): MessageDeltos[] {
  return Array.isArray(message.deltos)
    ? (message.deltos as MessageDeltos[])
    : [];
}

function draftsOf(message: MessageWithDeltos): DeltosDraft[] {
  return Array.isArray(message.deltos_drafts)
    ? (message.deltos_drafts as DeltosDraft[])
    : [];
}

type DeltosPanelContextValue = {
  open: (deltos: OpenDeltos) => void;
  /** Shows a deltos while the answer writes it (by its tool call). */
  openDraft: (toolCallId: string) => void;
  available: boolean;
  /** The conversation registers how it brings a message into view. */
  setShowMessage: (show: ((messageId: string) => void) | null) => void;
};

const DeltosPanelContext = createContext<DeltosPanelContextValue | null>(null);

/** Lets the panel bring the message that made a version into view. */
export function useDeltosMessageScroller(show: (messageId: string) => void) {
  const setShowMessage = useContext(DeltosPanelContext)?.setShowMessage;
  useEffect(() => {
    if (!setShowMessage) return undefined;
    setShowMessage(show);
    return () => setShowMessage(null);
  }, [setShowMessage, show]);
}

/** The panel of a conversation's deltos; without a source none opens. */
export function DeltosPanelProvider({
  children,
  source,
  organizationId,
  workspaceId,
  messages,
  onAskAboutPassage,
  linkFor,
  initial,
}: {
  children: ReactNode;
  source?: DeltosSource;
  organizationId?: string;
  workspaceId?: string;
  /** The conversation's messages: which made a version, and the newest. */
  messages?: readonly MessageWithDeltos[];
  /** Puts a quoted passage into the composer; offers "Im Chat ändern". */
  onAskAboutPassage?: (passage: string) => void;
  /** A link that opens the conversation at a deltos's version. */
  linkFor?: (deltosId: string, version: number) => string | null;
  /** The deltos to open first, e.g. from a link. */
  initial?: OpenDeltos | null;
}) {
  const [current, setCurrent] = useState<OpenDeltos | null>(initial ?? null);
  const initialKey = initial ? `${initial.deltosId}:${initial.version}` : '';
  useEffect(() => {
    if (!initial) return;
    setCurrent(initial);
    trackAppEvent('deltos_opened', { via: 'link' });
    // Only a new link reopens; the object itself may change on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKey]);
  // A deltos the answer is writing, shown until it is made.
  const [draftId, setDraftId] = useState<string | null>(null);
  const close = useCallback(() => setCurrent(null), []);
  const showMessageRef = useRef<((messageId: string) => void) | null>(null);
  const [canShowMessage, setCanShowMessage] = useState(false);
  const setShowMessage = useCallback(
    (show: ((messageId: string) => void) | null) => {
      showMessageRef.current = show;
      setCanShowMessage(Boolean(show));
    },
    [],
  );
  const drafts = useMemo(
    () => (messages ?? []).flatMap((message) => draftsOf(message)),
    [messages],
  );
  const draft = draftId
    ? drafts.find((item) => item.tool_call_id === draftId)
    : undefined;
  // The draft becomes the version it made; one that failed closes.
  useEffect(() => {
    if (!draftId) return;
    if (!draft) {
      setDraftId(null);
    } else if (draft.done && draft.deltos_id && draft.version) {
      setDraftId(null);
      setCurrent({ deltosId: draft.deltos_id, version: draft.version });
    }
  }, [draftId, draft]);
  const newestCard = useCallback(
    (deltosId: string) => {
      let found: MessageDeltos | undefined;
      for (const message of messages ?? []) {
        for (const card of cardsOf(message)) {
          if (
            card.deltos_id === deltosId &&
            (!found || card.version > found.version)
          ) {
            found = card;
          }
        }
      }
      return found;
    },
    [messages],
  );
  const open = useCallback((deltos: OpenDeltos) => {
    setDraftId(null);
    setCurrent(deltos);
    trackAppEvent('deltos_opened', { via: 'card' });
  }, []);
  const openDraft = useCallback(
    (toolCallId: string) => {
      const found = drafts.find((item) => item.tool_call_id === toolCallId);
      if (!found) return;
      trackAppEvent('deltos_opened', { via: 'writing' });
      // Edits by replacement have no text to show while they are written:
      // the deltos opens, with a line that yeos is working on it.
      const existing =
        found.mode === 'edit' && !found.body && found.deltos_id
          ? newestCard(found.deltos_id)
          : undefined;
      if (existing) {
        setDraftId(null);
        setCurrent({ deltosId: existing.deltos_id, version: existing.version });
        return;
      }
      setCurrent(null);
      setDraftId(toolCallId);
    },
    [drafts, newestCard],
  );
  const value = useMemo(
    () => ({
      open,
      openDraft,
      available: Boolean(source),
      setShowMessage,
    }),
    [open, openDraft, source, setShowMessage],
  );

  const madeBy = useMemo(() => {
    const byVersion = new Map<string, string>();
    for (const message of messages ?? []) {
      for (const card of cardsOf(message)) {
        byVersion.set(`${card.deltos_id}:${card.version}`, message.id);
      }
    }
    return byVersion;
  }, [messages]);
  const latest = current ? newestCard(current.deltosId) : undefined;
  const writing = Boolean(
    current &&
    drafts.some((item) => !item.done && item.deltos_id === current.deltosId),
  );

  return (
    <DeltosPanelContext.Provider value={value}>
      {children}
      {current && source ? (
        <DeltosPanel
          key={current.deltosId}
          source={source}
          organizationId={organizationId}
          workspaceId={workspaceId}
          deltosId={current.deltosId}
          version={current.version}
          onVersion={(version) =>
            setCurrent({ deltosId: current.deltosId, version })
          }
          onClose={close}
          latest={latest}
          messageIdOf={(version) =>
            canShowMessage
              ? madeBy.get(`${current.deltosId}:${version}`)
              : undefined
          }
          onShowMessage={(messageId) => showMessageRef.current?.(messageId)}
          onAsk={onAskAboutPassage}
          linkFor={linkFor}
          writing={writing}
        />
      ) : null}
      {draft && !current && source ? (
        <DeltosDraftPanel
          draft={draft}
          organizationId={organizationId}
          workspaceId={workspaceId}
          onClose={() => setDraftId(null)}
        />
      ) : null}
    </DeltosPanelContext.Provider>
  );
}

const CARD_CLASS =
  'flex w-full max-w-md min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white text-left hover:border-gray-300 disabled:cursor-default dark:border-gray-700 dark:bg-zinc-900 dark:hover:border-gray-600';

/** The card's head: icon, title and one line under it. */
function CardHead({
  icon,
  title,
  line,
}: {
  icon: ReactNode;
  title: string;
  line: ReactNode;
}) {
  return (
    <span className="flex min-w-0 items-center gap-3 px-4 py-3">
      {icon}
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {title}
        </span>
        <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
          {line}
        </span>
      </span>
    </span>
  );
}

/**
 * A few lines of the page under the card's head, fading out: its start, or
 * while it is written its newest lines.
 */
function CardPreview({ text, tail }: { text: string; tail?: boolean }) {
  if (!text) return null;
  return (
    <span
      aria-hidden
      className={`relative block h-[4.5rem] overflow-hidden border-t border-gray-100 bg-zinc-50/60 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-950/40 ${tail ? 'flex flex-col justify-end' : ''}`}
    >
      <span className="block whitespace-pre-line text-xs leading-5 text-zinc-600 dark:text-zinc-400">
        {text}
      </span>
      <span
        className={`pointer-events-none absolute inset-x-0 h-8 from-white dark:from-zinc-900 ${tail ? 'top-0 bg-gradient-to-b' : 'bottom-0 bg-gradient-to-t'}`}
      />
    </span>
  );
}

/** A card for a deltos an answer made or changed; opens that version. */
export function ConversationDeltosCard({ deltos }: { deltos: MessageDeltos }) {
  const { t } = useTranslation('chatKit');
  const panel = useContext(DeltosPanelContext);
  const description = [
    `deltos · ${t('deltos.versionShort', { version: deltos.version })}`,
    deltos.change_note,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <button
      type="button"
      disabled={!panel?.available}
      onClick={() =>
        panel?.open({ deltosId: deltos.deltos_id, version: deltos.version })
      }
      aria-label={t('deltos.open', { title: deltos.title })}
      className={CARD_CLASS}
    >
      <CardHead
        icon={
          <FileText className="h-5 w-5 shrink-0 text-zinc-500 dark:text-zinc-400" />
        }
        title={deltos.title}
        line={description}
      />
      <CardPreview text={deltos.excerpt ?? ''} />
    </button>
  );
}

// The newest lines of a page being written, enough to fill the preview.
const DRAFT_PREVIEW_CHARS = 400;

/** A card for a deltos the answer is writing; opens it as it grows. */
export function ConversationDeltosDraftCard({ draft }: { draft: DeltosDraft }) {
  const { t } = useTranslation('chatKit');
  const panel = useContext(DeltosPanelContext);
  const title = draft.title || t('deltos.newDraft');
  const preview = useMemo(
    () => plainDeltosText(draft.body).slice(-DRAFT_PREVIEW_CHARS),
    [draft.body],
  );
  return (
    <button
      type="button"
      disabled={!panel?.available}
      onClick={() => panel?.openDraft(draft.tool_call_id)}
      aria-label={t('deltos.watch', { title })}
      className={CARD_CLASS}
    >
      <CardHead
        icon={
          <Loader2
            aria-hidden
            className="h-5 w-5 shrink-0 animate-spin text-zinc-500 dark:text-zinc-400"
          />
        }
        title={title}
        line={
          <>
            {draft.mode === 'edit' ? t('deltos.revising') : t('deltos.writing')}
            {panel?.available ? (
              <span className="font-medium text-zinc-700 dark:text-zinc-200">
                {' · '}
                {t('deltos.watchLive')}
              </span>
            ) : null}
          </>
        }
      />
      <CardPreview text={preview} tail />
    </button>
  );
}

/** A deltos while the answer writes it: the text as far as it has come. */
function DeltosDraftPanel({
  draft,
  organizationId,
  workspaceId,
  onClose,
}: {
  draft: DeltosDraft;
  organizationId?: string;
  workspaceId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation('chatKit');
  const files = useMemo(() => ({}), []);
  const getComponents = useMarkdownComponents({
    organizationId,
    workspaceId,
    files,
  });
  const title = draft.title || t('deltos.newDraft');
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [onClose]);
  return createPortal(
    <div
      role="dialog"
      aria-label={title}
      aria-modal="true"
      className="fixed inset-0 z-[100] flex h-dvh flex-col bg-background"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-4 text-foreground">
        <span className="min-w-0 truncate font-medium">{title}</span>
        <span className="flex shrink-0 items-center gap-3">
          <span
            role="status"
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden className="size-4 animate-spin" />
            {draft.mode === 'edit' ? t('deltos.revising') : t('deltos.writing')}
          </span>
          <Button
            onClick={onClose}
            size="icon"
            variant="outline"
            className="shrink-0"
            aria-label={t('deltos.close')}
          >
            <X />
          </Button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-background text-foreground">
        <div className="mx-auto w-full max-w-[46rem] px-6 pb-24 pt-10 sm:px-12 sm:pt-20">
          <article className="prose prose-zinc w-full max-w-none text-[1.0625rem] leading-relaxed dark:prose-invert prose-headings:font-semibold prose-headings:tracking-tight prose-h1:mb-8 prose-h1:mt-0 prose-h1:text-4xl prose-h1:font-bold prose-h2:mb-3 prose-h2:mt-12 prose-h2:text-2xl prose-h3:mt-8 prose-h3:text-xl prose-hr:my-10">
            <MessageContent
              content={withoutMarkers(draft.body)}
              citations={[]}
              components={getComponents([])}
              citationContextVersion={files}
              organizationId={organizationId}
              workspaceId={workspaceId}
              streaming={!draft.done}
            />
          </article>
        </div>
      </div>
    </div>,
    document.body,
  );
}

type LoadState =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; version: DeltosVersion };

const MIN_BESIDE_WIDTH = 448;
const DEFAULT_BESIDE_WIDTH = 760;

function DeltosPanel({
  source,
  organizationId,
  workspaceId,
  deltosId,
  version,
  onVersion,
  onClose,
  latest,
  messageIdOf,
  onShowMessage,
  onAsk,
  linkFor,
  aside,
  writing,
}: {
  source: DeltosSource;
  organizationId?: string;
  workspaceId?: string;
  deltosId: string;
  version: number;
  onVersion: (version: number) => void;
  /** Unset on a page of its own: no close button. */
  onClose?: () => void;
  /** The newest version the conversation's answers have made so far. */
  latest?: MessageDeltos;
  /** The message whose answer made a version, if it is in the chat. */
  messageIdOf?: (version: number) => string | undefined;
  onShowMessage?: (messageId: string) => void;
  onAsk?: (passage: string) => void;
  linkFor?: (deltosId: string, version: number) => string | null;
  /** A line under the header, e.g. who shared the deltos. */
  aside?: ReactNode;
  /** yeos is writing a new version of this deltos right now. */
  writing?: boolean;
}) {
  const { t, i18n } = useTranslation('chatKit');
  const [sharing, setSharing] = useState(false);
  const close = onClose ?? (() => undefined);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [summary, setSummary] = useState<DeltosSummary | undefined>();
  const [summaryKey, setSummaryKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameFailed, setRenameFailed] = useState(false);
  const [beside, setBeside] = useState(false);
  // The newest version is always the editable page; edits save themselves.
  const [dirty, setDirty] = useState(false);
  // Edits that could not be saved: leaving asks first.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  // A version the page's own autosave made: shown without reloading it.
  const ownVersion = useRef<number | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  // Loads the shown version again from the server (its text may be newer
  // than what the page loaded, after autosaves).
  const [reloadKey, setReloadKey] = useState(0);
  const downloadView = source.save ? 'member' : 'shared';
  const pdf = useDeltosPdf(source.pdf, () =>
    trackAppEvent('deltos_downloaded', { format: 'pdf', view: downloadView }),
  );
  const word = useDeltosPdf(source.word, () =>
    trackAppEvent('deltos_downloaded', { format: 'docx', view: downloadView }),
  );
  // One line under the header while a file is made, or when it failed.
  const exportNotice =
    pdf.state !== 'idle'
      ? {
          download: pdf,
          preparing: t('deltos.preparingPdf'),
          failed: t('deltos.pdfFailed'),
        }
      : word.state !== 'idle'
        ? {
            download: word,
            preparing: t('deltos.preparingWord'),
            failed: t('deltos.wordFailed'),
          }
        : null;
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [width, setWidth] = useState(DEFAULT_BESIDE_WIDTH);
  const newestAtOpen = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ownVersion.current === version) {
      setState((current) =>
        current.status === 'ready'
          ? {
              status: 'ready',
              version: {
                ...current.version,
                version,
                current_version: Math.max(
                  current.version.current_version,
                  version,
                ),
              },
            }
          : current,
      );
      return undefined;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    source
      .version(deltosId, version)
      .then((loaded) => {
        if (!cancelled) setState({ status: 'ready', version: loaded });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'failed' });
      });
    return () => {
      cancelled = true;
    };
  }, [source, deltosId, version, reloadKey]);

  // Reloaded when an answer or a rename makes a version the list lacks.
  const latestVersion = latest?.version ?? 0;
  useEffect(() => {
    let cancelled = false;
    source
      .summary(deltosId)
      .then((found) => {
        if (cancelled) return;
        setSummary(found);
        if (found && newestAtOpen.current === null) {
          newestAtOpen.current = found.current_version;
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [source, deltosId, latestVersion, summaryKey]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      // Escape in the text belongs to the editor (the "/" menu); the share
      // dialog closes itself.
      if (event.key !== 'Escape' || sharing) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('[contenteditable="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (renaming !== null) setRenaming(null);
      else if (menuOpen) setMenuOpen(false);
      else if (onClose) leaveRef.current(onClose);
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [onClose, menuOpen, renaming, sharing]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOutside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [menuOpen]);

  const loaded = state.status === 'ready' ? state.version : null;
  // The list may lag behind a version this page just saved.
  const newest = Math.max(
    summary?.current_version ?? 0,
    loaded?.current_version ?? 0,
    latestVersion,
  );
  const title = loaded?.title ?? summary?.title ?? '';
  const shown = summary?.versions.find((item) => item.version === version);
  const madeIn = messageIdOf?.(version);
  const link = linkFor?.(deltosId, version) ?? null;
  // An answer made a version after the page opened: offered, not swapped in.
  const arrived =
    latest &&
    newestAtOpen.current !== null &&
    latest.version > newestAtOpen.current &&
    latest.version !== version
      ? latest
      : undefined;

  // The newest version is the editable page (D7); while edits wait to be
  // saved it stays one even when a newer version arrived (the save then
  // reports the conflict instead of dropping the text).
  const canEdit =
    Boolean(source.save) &&
    loaded !== null &&
    (newest === 0 || loaded.version === newest || dirty);
  const startSharing = () => {
    setMenuOpen(false);
    setSharing(true);
  };
  const editSaved = (result: { changed: boolean; version: number }) => {
    if (!result.changed) return;
    newestAtOpen.current = Math.max(newestAtOpen.current ?? 0, result.version);
    setSummaryKey((key) => key + 1);
    if (result.version !== version) {
      ownVersion.current = result.version;
      onVersion(result.version);
    }
  };
  /** A fresh editor on the newest version (after a conflict or discard). */
  const reopenNewest = async () => {
    const found = await source.summary(deltosId).catch(() => undefined);
    restart();
    if (found) onVersion(found.current_version);
  };
  /** Drops what the page holds and loads the shown version again. */
  const restart = () => {
    setDirty(false);
    ownVersion.current = null;
    setEditorKey((key) => key + 1);
    setReloadKey((key) => key + 1);
    setSummaryKey((key) => key + 1);
  };

  const describe = (item: DeltosVersionSummary) =>
    [
      t('deltos.versionShort', { version: item.version }),
      item.author_kind === 'member'
        ? t('deltos.editedByHand')
        : item.change_note,
    ]
      .filter(Boolean)
      .join(' · ');

  /** Saves pending edits, then runs `action`; asks first when they could
   * not be saved. */
  const leave = (action: () => void) => {
    setMenuOpen(false);
    const flush = flushRef.current;
    if (!dirty || !flush) {
      action();
      return;
    }
    void flush().then((saved) => {
      if (saved) action();
      else setLeaving(() => action);
    });
  };
  const registerFlush = useCallback((flush: () => Promise<boolean>) => {
    flushRef.current = flush;
  }, []);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  // A version the agent made while the page is open replaces the page,
  // unless the member has edits waiting (those save first or conflict).
  const arrivedVersion = arrived?.version;
  useEffect(() => {
    if (
      arrivedVersion === undefined ||
      !source.save ||
      dirty ||
      version < (newestAtOpen.current ?? 0)
    ) {
      return;
    }
    newestAtOpen.current = arrivedVersion;
    ownVersion.current = null;
    setEditorKey((key) => key + 1);
    onVersion(arrivedVersion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivedVersion]);

  const ask = (passage?: string) => {
    if (!onAsk) return;
    const quote = deltosQuote(title, version, passage);
    // Beside the chat the page stays, and so does the editor.
    if (beside) {
      onAsk(quote);
      setMenuOpen(false);
      return;
    }
    leave(() => {
      onAsk(quote);
      close();
    });
  };

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const saveTitle = async () => {
    const next = (renaming ?? '').trim();
    if (!source.rename || !next || next === title) {
      setRenaming(null);
      return;
    }
    try {
      // The new title goes on the newest version, with its content as saved
      // (pending edits first).
      if (flushRef.current && !(await flushRef.current())) {
        setRenameFailed(true);
        return;
      }
      const found = await source.summary(deltosId).catch(() => undefined);
      const current = Math.max(found?.current_version ?? 0, newest);
      const base = await source.version(deltosId, current);
      const made = await source.rename(deltosId, current, next, base.body);
      setRenaming(null);
      setRenameFailed(false);
      newestAtOpen.current = Math.max(newestAtOpen.current ?? 0, made);
      setSummaryKey((key) => key + 1);
      // The page shows the renamed version; its editor starts on it.
      ownVersion.current = made;
      setState({
        status: 'ready',
        version: { ...base, title: next, version: made, current_version: made },
      });
      setEditorKey((key) => key + 1);
      onVersion(made);
    } catch {
      setRenameFailed(true);
    }
  };

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent) => {
      const max = Math.round(window.innerWidth * 0.85);
      setWidth(
        Math.min(
          max,
          Math.max(MIN_BESIDE_WIDTH, window.innerWidth - moved.clientX),
        ),
      );
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
  };

  const when = shown
    ? new Date(shown.created_at).toLocaleString(i18n?.language, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : null;

  return createPortal(
    <div
      role="dialog"
      aria-label={title || 'deltos'}
      aria-modal={beside ? undefined : 'true'}
      // A page over the chat; on wide screens it can sit beside it instead.
      className={
        beside
          ? 'fixed inset-y-0 right-0 z-[100] flex h-dvh max-w-full flex-col border-l border-border bg-background shadow-2xl'
          : 'fixed inset-0 z-[100] flex h-dvh flex-col bg-slate-900'
      }
      style={beside ? { width } : undefined}
      onClick={(event) => event.stopPropagation()}
    >
      {beside ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('deltos.resize')}
          onPointerDown={startResize}
          className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize hover:bg-primary/20"
        />
      ) : null}
      {/* Above the editor's sticky toolbar, so the title menu is not under it. */}
      <div className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-4 text-foreground">
        {/* The title gives way first; the close button never does. */}
        <div ref={menuRef} className="relative flex min-w-0 flex-1">
          {renaming !== null ? (
            <input
              autoFocus
              aria-label={t('deltos.rename')}
              value={renaming}
              maxLength={200}
              onChange={(event) => setRenaming(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void saveTitle();
              }}
              onBlur={() => void saveTitle()}
              className="h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 font-medium"
            />
          ) : (
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={t('deltos.menu', { title })}
              onClick={() => setMenuOpen((open) => !open)}
              className="flex min-w-0 items-center gap-1 rounded-md px-2 py-1 -ml-2 font-medium hover:bg-muted"
            >
              <span className="min-w-0 truncate">{title}</span>
              <ChevronDown aria-hidden className="size-4 shrink-0 opacity-60" />
            </button>
          )}
          {menuOpen ? (
            <div
              role="menu"
              aria-label={t('deltos.menu', { title })}
              className={`absolute left-0 top-full z-10 mt-2 max-h-[70vh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto ${MENU_SURFACE_CLASS}`}
            >
              {shown ? (
                <p className="px-2.5 pb-1.5 pt-1 text-xs text-muted-foreground">
                  {[
                    t('deltos.versionShort', { version }),
                    shown.author_kind === 'member'
                      ? t('deltos.editedByHand')
                      : t('deltos.byAgent'),
                    when,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : null}
              {madeIn && onShowMessage ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={() =>
                    beside
                      ? (setMenuOpen(false), onShowMessage(madeIn))
                      : leave(() => {
                          close();
                          onShowMessage(madeIn);
                        })
                  }
                >
                  <MessagesSquare />
                  {t('deltos.goToMessage')}
                </button>
              ) : null}
              {link ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={() => void copyLink()}
                >
                  {copied ? <Check /> : <Link2 />}
                  {copied ? t('deltos.linkCopied') : t('deltos.copyLink')}
                </button>
              ) : null}
              {source.shares ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={startSharing}
                >
                  <Share2 />
                  {t('deltos.share.open')}
                </button>
              ) : null}
              {onAsk ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={() => ask()}
                >
                  <MessageSquareQuote />
                  {t('deltos.changeInChat')}
                </button>
              ) : null}
              {source.rename ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={() => {
                    setMenuOpen(false);
                    setRenameFailed(false);
                    setRenaming(title);
                  }}
                >
                  <Pencil />
                  {t('deltos.rename')}
                </button>
              ) : null}
              {loaded || pdf.available || word.available ? (
                <div className={MENU_SEPARATOR_CLASS} />
              ) : null}
              {pdf.available ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  disabled={pdf.state === 'preparing'}
                  onClick={() => {
                    setMenuOpen(false);
                    void pdf.start(deltosId, version);
                  }}
                >
                  {pdf.state === 'preparing' ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Download />
                  )}
                  {pdf.state === 'preparing'
                    ? t('deltos.preparingPdf')
                    : t('deltos.downloadPdf')}
                </button>
              ) : null}
              {word.available ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  disabled={word.state === 'preparing'}
                  onClick={() => {
                    setMenuOpen(false);
                    void word.start(deltosId, version);
                  }}
                >
                  {word.state === 'preparing' ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <FileText />
                  )}
                  {word.state === 'preparing'
                    ? t('deltos.preparingWord')
                    : t('deltos.downloadWord')}
                </button>
              ) : null}
              {loaded ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={() => {
                    setMenuOpen(false);
                    setSourcesOpen(true);
                  }}
                >
                  <BookOpen />
                  {t('deltos.sources')}
                </button>
              ) : null}
              {summary && summary.versions.length > 1 ? (
                <>
                  <div className={MENU_SEPARATOR_CLASS} />
                  <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-muted-foreground">
                    {t('deltos.versions')}
                  </p>
                  {[...summary.versions].reverse().map((item) => (
                    <button
                      key={item.version}
                      type="button"
                      role="menuitemradio"
                      aria-checked={item.version === version}
                      className={MENU_ITEM_CLASS}
                      onClick={() => leave(() => onVersion(item.version))}
                    >
                      <span className="flex size-4 shrink-0 items-center justify-center">
                        {item.version === version ? <Check /> : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {describe(item)}
                      </span>
                    </button>
                  ))}
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {source.shares ? (
            <Button
              variant="outline"
              size="icon"
              className="shrink-0"
              aria-label={t('deltos.share.open')}
              title={t('deltos.share.open')}
              onClick={startSharing}
            >
              <Share2 />
            </Button>
          ) : null}
          {newest > 0 && version < newest ? (
            <Button
              variant="outline"
              className="shrink-0"
              onClick={() => leave(() => onVersion(newest))}
            >
              {t('deltos.newest')}
            </Button>
          ) : null}
          {onAsk ? (
            <Button
              variant="outline"
              size="icon"
              className="hidden shrink-0 lg:inline-flex"
              aria-pressed={beside}
              aria-label={beside ? t('deltos.hideChat') : t('deltos.showChat')}
              title={beside ? t('deltos.hideChat') : t('deltos.showChat')}
              onClick={() => setBeside((value) => !value)}
            >
              <PanelRight />
            </Button>
          ) : null}
        </div>
        {onClose ? (
          <Button
            onClick={() => leave(onClose)}
            size="icon"
            variant="outline"
            className="shrink-0"
            aria-label={t('deltos.close')}
          >
            <X />
          </Button>
        ) : null}
      </div>
      {aside ? (
        <div className="shrink-0 border-b border-border bg-background px-4 py-2 text-sm text-muted-foreground">
          {aside}
        </div>
      ) : null}
      {leaving ? (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-50"
        >
          <span className="min-w-0">{t('deltos.unsavedChanges')}</span>
          <span className="flex shrink-0 gap-2">
            <Button variant="outline" onClick={() => setLeaving(null)}>
              {t('deltos.keepEditing')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const action = leaving;
                setLeaving(null);
                restart();
                action();
              }}
            >
              {t('deltos.discardChanges')}
            </Button>
          </span>
        </div>
      ) : null}
      {exportNotice ? (
        <div
          role={exportNotice.download.state === 'failed' ? 'alert' : 'status'}
          className={`flex shrink-0 items-center justify-between gap-3 bg-background px-4 py-2 text-sm ${exportNotice.download.state === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          <span className="flex min-w-0 items-center gap-2">
            {exportNotice.download.state === 'preparing' ? (
              <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" />
            ) : null}
            {exportNotice.download.state === 'failed'
              ? exportNotice.failed
              : exportNotice.preparing}
          </span>
          {exportNotice.download.state === 'failed' ? (
            <Button
              variant="ghost"
              size="icon"
              className="size-7 shrink-0"
              aria-label={t('deltos.close')}
              onClick={exportNotice.download.dismiss}
            >
              <X />
            </Button>
          ) : null}
        </div>
      ) : null}
      {sourcesOpen && loaded ? (
        <section
          aria-label={t('deltos.sources')}
          className="max-h-[40vh] shrink-0 overflow-y-auto border-b border-border bg-background px-4 py-3 text-foreground"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium">{t('deltos.sources')}</h2>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={t('deltos.close')}
              onClick={() => setSourcesOpen(false)}
            >
              <X />
            </Button>
          </div>
          <DeltosSourceList citations={loaded.citations} />
        </section>
      ) : null}
      {writing ? (
        <p
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-border bg-muted px-4 py-2 text-sm text-foreground"
        >
          <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" />
          {t('deltos.writingBanner')}
        </p>
      ) : null}
      {renameFailed ? (
        <p className="shrink-0 bg-background px-4 py-2 text-sm text-destructive">
          {t('deltos.renameFailed')}
        </p>
      ) : null}
      {arrived ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm text-foreground">
          <span className="min-w-0 truncate">
            {[
              t('deltos.newVersion', { version: arrived.version }),
              arrived.change_note,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <Button
            variant="outline"
            className="shrink-0"
            onClick={() => leave(() => onVersion(arrived.version))}
          >
            {t('deltos.showVersion')}
          </Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto bg-background text-foreground">
        {state.status === 'loading' ? (
          <p className="p-6 text-sm text-muted-foreground">
            {t('deltos.loading')}
          </p>
        ) : state.status === 'failed' ? (
          <p className="p-6 text-sm text-destructive">{t('deltos.failed')}</p>
        ) : canEdit && source.save ? (
          <Suspense
            fallback={
              // The page as it reads while the editor loads, so it does not
              // jump.
              <div className="mx-auto w-full max-w-[46rem] px-6 pb-24 pt-10 sm:px-12 sm:pt-20">
                <DeltosDocument
                  source={source}
                  organizationId={organizationId}
                  workspaceId={workspaceId}
                  version={state.version}
                />
              </div>
            }
          >
            <div {...{ [DELTOS_TEXT_ATTRIBUTE]: '' }}>
              <DeltosEditor
                key={`${deltosId}:${editorKey}`}
                version={state.version}
                save={source.save}
                imageUrl={(displayRef) =>
                  source.imageUrl(state.version, displayRef)
                }
                organizationId={organizationId}
                workspaceId={workspaceId}
                onSaved={editSaved}
                onRegisterFlush={registerFlush}
                onDirtyChange={setDirty}
                onAsk={onAsk ? (passage) => ask(passage) : undefined}
                onShowNewest={() => void reopenNewest()}
              />
            </div>
          </Suspense>
        ) : (
          // A page like Notion's: one calm column on the open canvas, no
          // sheet or margins around it.
          <div
            {...{ [DELTOS_TEXT_ATTRIBUTE]: '' }}
            className="mx-auto w-full max-w-[46rem] px-6 pb-24 pt-10 sm:px-12 sm:pt-20"
          >
            {newest > 0 && state.version.version < newest ? (
              <p className="mb-6 text-xs text-muted-foreground">
                {t('deltos.olderVersion')}
              </p>
            ) : null}
            <DeltosDocument
              source={source}
              organizationId={organizationId}
              workspaceId={workspaceId}
              version={state.version}
            />
          </div>
        )}
      </div>
      {onAsk ? (
        <PassageAskButton
          label={t('deltos.changeInChat')}
          attribute={DELTOS_TEXT_ATTRIBUTE}
          onAsk={(passage) => ask(passage)}
        />
      ) : null}
      {source.shares ? (
        <DeltosShareDialog
          open={sharing}
          onOpenChange={setSharing}
          shares={source.shares}
          deltosId={deltosId}
          title={title}
          version={loaded?.version}
        />
      ) : null}
    </div>,
    document.body,
  );
}

/** A document version, shown as the chat shows an answer. */
export function DeltosDocument({
  source,
  organizationId,
  workspaceId,
  version,
}: {
  source: DeltosSource;
  organizationId?: string;
  workspaceId?: string;
  version: DeltosVersion;
}) {
  const citations = version.citations;
  const fileIds = useMemo(
    () =>
      citations
        .map((citation) => citation?.['file_id'])
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    [citations],
  );
  const { files } = useCitedFiles(fileIds, { organizationId, workspaceId });
  const getComponents = useMarkdownComponents({
    organizationId,
    workspaceId,
    files,
  });
  const webImageUrl = useCallback(
    (displayRef: string) => source.imageUrl(version, displayRef),
    [source, version],
  );
  return (
    <article className="prose prose-zinc w-full max-w-none text-[1.0625rem] leading-relaxed dark:prose-invert prose-headings:font-semibold prose-headings:tracking-tight prose-h1:mb-8 prose-h1:mt-0 prose-h1:text-4xl prose-h1:font-bold prose-h2:mb-3 prose-h2:mt-12 prose-h2:text-2xl prose-h3:mt-8 prose-h3:text-xl prose-hr:my-10">
      <MessageContent
        content={version.body}
        citations={citations}
        components={getComponents(citations)}
        citationContextVersion={files}
        organizationId={organizationId}
        workspaceId={workspaceId}
        webImageUrl={webImageUrl}
      />
    </article>
  );
}

/**
 * deltos from a fixed set of versions (a shared chat's snapshot): read-only,
 * newest is the newest version in the set, and pictures are not served.
 */
export function snapshotDeltosSource(
  versions: readonly DeltosVersion[],
): DeltosSource {
  const newestOf = (deltosId: string) =>
    Math.max(
      0,
      ...versions
        .filter((item) => item.deltos_id === deltosId)
        .map((item) => item.version),
    );
  return {
    version: async (deltosId, version) => {
      const found = versions.find(
        (item) => item.deltos_id === deltosId && item.version === version,
      );
      if (!found) throw new Error('deltos version not in this snapshot');
      return { ...found, current_version: newestOf(deltosId) };
    },
    summary: async (deltosId) => {
      const own = versions
        .filter((item) => item.deltos_id === deltosId)
        .sort((a, b) => a.version - b.version);
      const last = own[own.length - 1];
      if (!last) return undefined;
      return {
        deltos_id: deltosId,
        kind: last.kind,
        title: last.title,
        current_version: last.version,
        versions: own.map((item) => ({
          version: item.version,
          title: item.title,
          change_note: item.change_note,
          author_kind: item.author_kind,
          author_identity_id: null,
          created_at: item.created_at,
        })),
      };
    },
    imageUrl: () => null,
  };
}

/**
 * The panel on its own, outside a conversation (the created documents page):
 * opens at `version` and lets the reader move between versions.
 */
export function DeltosViewer({
  source,
  organizationId,
  workspaceId,
  deltosId,
  version: initialVersion,
  onClose,
  linkFor,
  aside,
  via = 'documents',
}: {
  source: DeltosSource;
  organizationId?: string;
  workspaceId?: string;
  deltosId: string;
  version: number;
  /** Where the reader came from, for the opened event. */
  via?: 'documents' | 'shared';
  /** Unset on a page of its own: no close button. */
  onClose?: () => void;
  /** A link that opens the conversation at a deltos's version. */
  linkFor?: (deltosId: string, version: number) => string | null;
  /** A line under the header, e.g. who shared the deltos. */
  aside?: ReactNode;
}) {
  const [version, setVersion] = useState(initialVersion);
  // The panel is a portal on document.body: pages that render on the server
  // (shared deltos) show it once mounted in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    trackAppEvent('deltos_opened', { via });
  }, [deltosId, via]);
  if (!mounted) return null;
  return (
    <CitationViewerProvider>
      <DeltosPanel
        source={source}
        organizationId={organizationId}
        workspaceId={workspaceId}
        deltosId={deltosId}
        version={version}
        onVersion={setVersion}
        onClose={onClose}
        linkFor={linkFor}
        aside={aside}
      />
    </CitationViewerProvider>
  );
}
