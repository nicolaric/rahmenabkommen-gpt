import {
  ConversationComponent,
  ConversationInput,
  useConversationSession,
} from '@yeos/shared/chat-kit';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@yeos/shared/ui';
import { Check, LoaderCircle, Scale, Share2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFetcher } from 'react-router';
import { toast } from 'sonner';
import { Header } from '../lib/components/header';
import type { action as syncAction } from './action.sync-conversation';

const ORGANIZATION_ID = import.meta.env.VITE_YEOS_ORGANIZATION_ID as string;
const FRONTEND_URL = import.meta.env.VITE_FRONTEND_URL as string;
// yeos tag of the treaty documents. When set, answers use only those documents
// unless the visitor turns on EU law; then every document (treaties and the
// adopted EU acts) is searched. Unset: no switch, every document is searched.
const TREATY_TAG = (
  import.meta.env.VITE_YEOS_TREATY_TAG as string | undefined
)?.trim();
const INCLUDE_EU_LAW_KEY = 'includeEuLaw';

export default function Index() {
  const { t } = useTranslation('common');
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [includeEuLaw, setIncludeEuLaw] = useState(false);
  const syncFetcher = useFetcher<typeof syncAction>();
  const shareFetcher = useFetcher<typeof syncAction>();

  // Sending, the running answer, the quoted passage and cancelling
  const session = useConversationSession({
    organizationId: ORGANIZATION_ID,
    requireDocumentSources: true,
    documentContext:
      TREATY_TAG && !includeEuLaw
        ? { scope: 'tagged', document_tags: [TREATY_TAG], document_ids: [] }
        : null,
  });
  const { conversationId, isStreaming, messages, inputRef } = session;

  const sharedId =
    shareFetcher.data && 'id' in shareFetcher.data
      ? shareFetcher.data.id
      : null;
  const shareUrl = sharedId ? `${FRONTEND_URL}/conversations/${sharedId}` : '';

  const resetConversation = useCallback(() => {
    session.reset();
    inputRef.current?.focus();
  }, [session.reset, inputRef]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [inputRef]);

  // The choice is remembered in the browser (read after hydration, so the
  // server render and the first client render agree).
  useEffect(() => {
    if (!TREATY_TAG) return;
    try {
      setIncludeEuLaw(localStorage.getItem(INCLUDE_EU_LAW_KEY) === '1');
    } catch {
      // storage unavailable (e.g. blocked): keep the default
    }
  }, []);

  const handleIncludeEuLawChange = (checked: boolean) => {
    setIncludeEuLaw(checked);
    try {
      localStorage.setItem(INCLUDE_EU_LAW_KEY, checked ? '1' : '0');
    } catch {
      // ignore
    }
  };

  // Store every finished answer for the stats page and later sharing
  const wasStreamingRef = useRef(false);
  useEffect(() => {
    if (wasStreamingRef.current && !isStreaming && conversationId) {
      syncFetcher.submit(
        { conversationId },
        { method: 'post', action: '/action/sync-conversation' },
      );
    }
    wasStreamingRef.current = isStreaming;
  }, [isStreaming, conversationId, syncFetcher]);

  useEffect(() => {
    if (shareFetcher.state !== 'idle' || !shareFetcher.data) return;
    if ('id' in shareFetcher.data) {
      setShareDialogOpen(true);
    } else {
      toast.error(t('share.error'));
    }
  }, [shareFetcher.state, shareFetcher.data, t]);

  const handleShare = () => {
    if (!conversationId) return;
    shareFetcher.submit(
      { conversationId, intent: 'share' },
      { method: 'post', action: '/action/sync-conversation' },
    );
  };

  const input = (
    <div className="mx-auto w-full max-w-2xl">
      <ConversationInput
        {...session.input}
        placeholder={t('askYourQuestion')}
        controls={
          TREATY_TAG && (
            <button
              type="button"
              role="switch"
              aria-checked={includeEuLaw}
              aria-label={t('includeEuLaw')}
              title={t('includeEuLawHint')}
              onClick={() => handleIncludeEuLawChange(!includeEuLaw)}
              className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap transition-colors ${
                includeEuLaw
                  ? 'bg-primary/10 text-primary hover:bg-primary/15'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              {includeEuLaw ? (
                <Check className="size-4" />
              ) : (
                <Scale className="size-4" />
              )}
              {t('euLaw')}
            </button>
          )
        }
      />
    </div>
  );

  if (messages.length === 0) {
    return (
      <>
        <Header hideLogo />
        <main
          data-chat-page="conversation"
          className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-8 px-4 pb-24"
        >
          <div className="flex flex-col items-center gap-6 text-center">
            <div className="flex items-center gap-3 lg:gap-5">
              <img
                src="/logo-colored.webp"
                alt=""
                className="size-10 lg:size-14"
              />
              <h1 className="text-2xl font-medium whitespace-nowrap min-[400px]:text-3xl sm:text-5xl lg:text-6xl">
                {t('appName')}
              </h1>
            </div>
            <p className="text-muted-foreground text-base text-balance md:text-xl">
              {t('intro')}
            </p>
          </div>
          <div className="w-full">{input}</div>
          <p className="text-muted-foreground text-center text-sm">
            {t('disclaimer')}
          </p>
          <a
            href="https://yeos.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm"
          >
            {t('poweredBy')}
            <img
              src="https://yeos.ai/img/logo-short.svg"
              alt=""
              className="size-4"
            />
            yeos.ai
          </a>
        </main>
      </>
    );
  }

  return (
    <>
      <Header onNavigateHome={resetConversation} hideAppName>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('share.button')}
          disabled={
            !conversationId || isStreaming || shareFetcher.state !== 'idle'
          }
          onClick={handleShare}
        >
          {shareFetcher.state !== 'idle' ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <Share2 />
          )}
        </Button>
      </Header>
      <div
        data-chat-page="conversation"
        className="flex min-h-[calc(100svh-3.5rem)] min-w-0 flex-col sm:h-[calc(100dvh-3.5rem)] sm:min-h-0"
      >
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <MessageScrollerProvider>
            <MessageScroller className="flex-1">
              <MessageScrollerViewport>
                <div className="mx-auto w-full max-w-3xl px-2 py-6 pb-28 sm:px-4">
                  <ConversationComponent
                    {...session.view}
                    hideWorkingStatus
                    organizationId={ORGANIZATION_ID}
                  />
                </div>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>
        </div>
        <div
          data-mobile-composer
          className="border-border bg-card/95 sticky bottom-0 z-20 shrink-0 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur"
        >
          {input}
          <p className="text-muted-foreground mx-auto mt-2 flex max-w-2xl flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-center text-xs">
            <span>{t('disclaimer')}</span>
            <span aria-hidden="true" className="max-sm:hidden">
              ·
            </span>
            <a
              href="https://yeos.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground flex items-center gap-1"
            >
              {t('poweredBy')}
              <img
                src="https://yeos.ai/img/logo-short.svg"
                alt=""
                className="size-3"
              />
              yeos.ai
            </a>
          </p>
        </div>
      </div>
      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('share.title')}</DialogTitle>
            <DialogDescription>{t('share.description')}</DialogDescription>
          </DialogHeader>
          <div className="border-border flex items-center gap-2 rounded-lg border p-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
            />
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(shareUrl);
                toast.success(t('share.copied'));
              }}
            >
              {t('share.copy')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
