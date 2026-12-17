import type {
  ConversationDocumentContext,
  DocumentMetadata,
} from '@yeos/data-access/api';
import { Spinner } from '@yeos/shared/ui';
import { Check, FileText, Search, Tag, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';

/* These mirror the DropdownMenu primitives in @yeos/shared/ui so the document
   context popups read as the same surface as every other menu in the app. They
   are plain classes rather than the components themselves because this popup is
   anchored inside the input and driven by local open state - the base-ui menu
   portals elsewhere in the app are mocked out under jsdom, which would cost the
   behavioural coverage this picker has. */
/* The composer menu and the document/tag pickers it opens share one roomy
   surface, so moving from the menu into a picker reads as one family. */
export const MENU_SURFACE_CLASS =
  'rounded-2xl border border-zinc-200 bg-white p-1.5 text-zinc-950 shadow-lg shadow-zinc-950/5 outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:shadow-black/40';

export const MENU_ITEM_CLASS =
  'relative flex w-full cursor-default select-none items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:bg-zinc-800 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4 [&_svg:not([class*="text-"])]:text-zinc-500 dark:[&_svg:not([class*="text-"])]:text-zinc-400';

const MENU_ITEM_ACTIVE = 'bg-zinc-100 dark:bg-zinc-800';

export const MENU_SEPARATOR_CLASS =
  '-mx-1.5 my-1.5 h-px bg-zinc-200 dark:bg-zinc-800';

const MENU_EMPTY_CLASS =
  'px-2 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400';

export type DocumentContextPickerMode = 'documents' | 'tags';

/**
 * The documents or tags the next question is limited to: the open picker,
 * its search, and the chosen items shown as cards in the composer.
 */
export function useDocumentContextPicker({
  documentOptions,
  onDocumentSearch,
  documentContext,
  onDocumentContextChange,
}: {
  documentOptions: DocumentMetadata[];
  onDocumentSearch?: (query: string) => Promise<DocumentMetadata[]>;
  documentContext: ConversationDocumentContext;
  onDocumentContextChange?: (
    context: ConversationDocumentContext,
  ) => void | Promise<void>;
}) {
  const { t } = useTranslation('chatKit');
  const [mode, setMode] = useState<DocumentContextPickerMode | null>(null);
  const [search, setSearch] = useState('');
  const [documentSearchResults, setDocumentSearchResults] = useState<
    DocumentMetadata[] | null
  >(null);
  const [isSearching, setIsSearching] = useState(false);

  const knownDocuments = useMemo(() => {
    const documents = new Map(
      documentOptions.map((document) => [document.id, document]),
    );
    for (const document of documentSearchResults ?? []) {
      documents.set(document.id, document);
    }
    return Array.from(documents.values());
  }, [documentOptions, documentSearchResults]);
  const tags = useMemo(
    () =>
      Array.from(
        new Set(knownDocuments.flatMap((document) => document.tags ?? [])),
      ).sort(),
    [knownDocuments],
  );
  const normalizedSearch = search.trim().toLowerCase();
  const filteredDocuments = useMemo(
    () =>
      (documentSearchResults ?? documentOptions).filter((document) =>
        document.name.toLowerCase().includes(normalizedSearch),
      ),
    [documentOptions, documentSearchResults, normalizedSearch],
  );
  const filteredTags = useMemo(
    () => tags.filter((tag) => tag.includes(normalizedSearch)),
    [tags, normalizedSearch],
  );

  useEffect(() => {
    if (mode !== 'documents' || !onDocumentSearch) {
      setDocumentSearchResults(null);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timeout = window.setTimeout(() => {
      void onDocumentSearch(search.trim())
        .then((documents) => {
          if (!cancelled) setDocumentSearchResults(documents);
        })
        .catch(() => {
          if (!cancelled) setDocumentSearchResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [mode, search, onDocumentSearch]);

  const open = useCallback((next: DocumentContextPickerMode) => {
    setMode(next);
    setSearch('');
  }, []);

  const close = useCallback(() => {
    setMode(null);
    setSearch('');
  }, []);

  const update = (context: ConversationDocumentContext) => {
    const change = async () => onDocumentContextChange?.(context);
    void change().catch(() => undefined);
  };

  const toggleDocument = (documentId: string) => {
    const selected = new Set(
      documentContext.scope === 'selected' ? documentContext.document_ids : [],
    );
    if (selected.has(documentId)) selected.delete(documentId);
    else selected.add(documentId);
    update({
      scope: selected.size ? 'selected' : 'default',
      document_ids: Array.from(selected),
      document_tags: [],
    });
  };

  const toggleTag = (tag: string) => {
    const selected = new Set(
      documentContext.scope === 'tagged' ? documentContext.document_tags : [],
    );
    if (selected.has(tag)) selected.delete(tag);
    else selected.add(tag);
    update({
      scope: selected.size ? 'tagged' : 'default',
      document_ids: [],
      document_tags: Array.from(selected),
    });
  };

  const removeItem = (value: string) => {
    if (documentContext.scope === 'selected') toggleDocument(value);
    else if (documentContext.scope === 'tagged') toggleTag(value);
  };

  const describeDocument = (document?: DocumentMetadata) => {
    const extension = document?.name.includes('.')
      ? document.name.split('.').pop()
      : undefined;
    const fileType = document?.fileType ?? extension;
    return fileType
      ? fileType.replace(/^\./, '').toUpperCase()
      : t('documentContext.document');
  };

  const activeItems =
    documentContext.scope === 'selected'
      ? documentContext.document_ids.map((id) => {
          const document = knownDocuments.find(
            (candidate) => candidate.id === id,
          );
          return {
            value: id,
            label: document?.name ?? id,
            description: describeDocument(document),
          };
        })
      : documentContext.document_tags.map((tag) => ({
          value: tag,
          label: tag,
          description: t('documentContext.tag'),
        }));

  return {
    mode,
    search,
    setSearch,
    isSearching,
    filteredDocuments,
    filteredTags,
    open,
    close,
    toggleDocument,
    toggleTag,
    removeItem,
    activeItems,
  };
}

export type DocumentContextPickerState = ReturnType<
  typeof useDocumentContextPicker
>;

/** The popup that picks documents or tags, opened from the composer menu. */
export function DocumentContextPicker({
  picker,
  documentContext,
  onClose,
  containerRef,
}: {
  picker: DocumentContextPickerState;
  documentContext: ConversationDocumentContext;
  onClose: () => void;
  containerRef: Ref<HTMLDivElement>;
}) {
  const { t } = useTranslation('chatKit');
  const { mode } = picker;
  if (!mode) return null;
  return (
    <div
      ref={containerRef}
      aria-busy={picker.isSearching}
      className={`absolute bottom-full left-2 z-50 mb-2 w-[min(20rem,calc(100vw-1.5rem))] ${MENU_SURFACE_CLASS}`}
    >
      {/* Search row, styled as a command palette input: flush with the
          surface, separated by a rule rather than boxed in. */}
      <div className="-mx-1.5 -mt-1.5 mb-1.5 flex items-center gap-2 border-b border-zinc-200 px-3.5 dark:border-zinc-800">
        <Search className="size-4 shrink-0 text-zinc-500 dark:text-zinc-400" />
        <input
          autoFocus
          value={picker.search}
          onChange={(event) => picker.setSearch(event.target.value)}
          placeholder={
            mode === 'documents'
              ? t('documentContext.searchDocuments')
              : t('documentContext.searchTags')
          }
          className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-zinc-500 dark:placeholder:text-zinc-400"
        />
        <button
          type="button"
          className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          onClick={onClose}
          aria-label={t('documentContext.close')}
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="max-h-56 overflow-y-auto">
        {picker.isSearching && mode === 'documents' ? (
          <div className="flex justify-center py-6">
            <Spinner className="size-4" />
          </div>
        ) : mode === 'documents' ? (
          picker.filteredDocuments.length === 0 ? (
            <p className={MENU_EMPTY_CLASS}>
              {t('documentContext.noDocuments')}
            </p>
          ) : (
            picker.filteredDocuments.map((document) => {
              const checked =
                documentContext.scope === 'selected' &&
                documentContext.document_ids.includes(document.id);
              return (
                <button
                  key={document.id}
                  type="button"
                  aria-pressed={checked}
                  className={MENU_ITEM_CLASS}
                  onClick={() => picker.toggleDocument(document.id)}
                >
                  <FileText />
                  <span className="flex-1 truncate">{document.name}</span>
                  {checked && (
                    <Check className="size-4 shrink-0 text-slate-900 dark:text-slate-50" />
                  )}
                </button>
              );
            })
          )
        ) : picker.filteredTags.length === 0 ? (
          <p className={MENU_EMPTY_CLASS}>{t('documentContext.noTags')}</p>
        ) : (
          picker.filteredTags.map((tag) => {
            const checked =
              documentContext.scope === 'tagged' &&
              documentContext.document_tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={checked}
                className={MENU_ITEM_CLASS}
                onClick={() => picker.toggleTag(tag)}
              >
                <Tag />
                <span className="flex-1 truncate">{tag}</span>
                {checked && (
                  <Check className="size-4 shrink-0 text-slate-900 dark:text-slate-50" />
                )}
              </button>
            );
          })
        )}
      </div>

      <div className={MENU_SEPARATOR_CLASS} />
      <div className="flex gap-1">
        <button
          type="button"
          className={`${MENU_ITEM_CLASS} ${
            mode === 'documents' ? MENU_ITEM_ACTIVE : ''
          }`}
          onClick={() => picker.open('documents')}
        >
          <FileText />
          {t('documentContext.documents')}
        </button>
        <button
          type="button"
          className={`${MENU_ITEM_CLASS} ${
            mode === 'tags' ? MENU_ITEM_ACTIVE : ''
          }`}
          onClick={() => picker.open('tags')}
        >
          <Tag />
          {t('documentContext.tags')}
        </button>
      </div>
    </div>
  );
}
