import type { DeltosVersion } from '@yeos/data-access/api';
import { Button } from '@yeos/shared/ui';
import type { Editor, JSONContent } from '@tiptap/react';
import { EditorContent, useEditor } from '@tiptap/react';
import {
  Bold,
  CheckSquare,
  Gauge,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useCitedFiles } from '../../hooks/use-cited-files';
import {
  MENU_ITEM_CLASS,
  MENU_SURFACE_CLASS,
} from '../document-context-picker';
import { createImageResolver } from '../generative-ui/image-block';
import { extractedImageUrl } from '../message-content';
import { useMarkdownComponents } from '../use-markdown-components';
import {
  DeltosEditorContext,
  type DeltosEditorContextValue,
} from './editor-context';
import { deltosExtensions } from './extensions';
import { createDeltosCodec, isAllowedHref, LAYOUT_BLOCK } from './markdown';

/** What saving a hand edit gave: a new version, or none if nothing changed. */
export type DeltosEditResult = { changed: boolean; version: number };

export type DeltosEditorProps = {
  /** The version the member edits; it must be the newest. */
  version: DeltosVersion;
  save: (
    deltosId: string,
    baseVersion: number,
    body: string,
  ) => Promise<DeltosEditResult>;
  /** Where a cited web or tool picture of the version is served. */
  imageUrl: (displayRef: string) => string | null;
  organizationId?: string;
  workspaceId?: string;
  onSaved: (result: DeltosEditResult) => void;
  /** Hands the panel a way to save pending edits now (before it leaves);
   * resolves false when they could not be saved. */
  onRegisterFlush?: (flush: () => Promise<boolean>) => void;
  /** Puts a block into the composer to change it in the chat. */
  onAsk?: (passage: string) => void;
  /** Leaves the editor for the newest version after a conflict. */
  onShowNewest?: () => void;
  /** Told once the member has changed the text. */
  onDirtyChange?: (dirty: boolean) => void;
};

/** The page's look (as `DeltosDocument`), on the editable surface. */
const PAGE_CLASS =
  'prose prose-zinc w-full max-w-none min-h-[50vh] text-[1.0625rem] leading-relaxed outline-none dark:prose-invert prose-headings:font-semibold prose-headings:tracking-tight prose-h1:mb-8 prose-h1:mt-0 prose-h1:text-4xl prose-h1:font-bold prose-h2:mb-3 prose-h2:mt-12 prose-h2:text-2xl prose-h3:mt-8 prose-h3:text-xl prose-hr:my-10 [&_a]:cursor-text';

type SlashRange = { from: number; to: number };
type SlashState = SlashRange & { query: string; top: number; left: number };

type SlashItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  run: (editor: Editor, range: SlashRange) => void;
};

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

function detailOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const detail = (error as { detail?: unknown }).detail;
  return typeof detail === 'string' ? detail : null;
}

/** "/" at the start of a paragraph, and the word typed after it. */
function findSlash(
  editor: Editor,
  container: HTMLElement | null,
): SlashState | null {
  const { selection } = editor.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== 'paragraph') return null;
  const before = $from.parent.textBetween(
    0,
    $from.parentOffset,
    undefined,
    '￼',
  );
  const match = before.match(/^\/([\p{L}\p{N}]{0,20})$/u);
  if (!match) return null;
  let top = 0;
  let left = 0;
  try {
    const box = (container ?? editor.view.dom).getBoundingClientRect();
    const coords = editor.view.coordsAtPos($from.pos);
    top = coords.bottom - box.top;
    left = Math.max(0, coords.left - box.left);
  } catch {
    // No layout (tests): the menu opens at the top.
  }
  return { query: match[1], from: $from.start(), to: $from.pos, top, left };
}

/** Puts a layout block at the top level where the cursor is. */
function insertLayoutBlock(editor: Editor, range: SlashRange, source: string) {
  editor.chain().focus().deleteRange(range).run();
  const { $from } = editor.state.selection;
  const node = { type: LAYOUT_BLOCK, attrs: { source, fresh: true } };
  const top = $from.depth >= 1 ? $from.node(1) : null;
  if (top && top.type.name === 'paragraph' && top.content.size === 0) {
    const from = $from.before(1);
    editor
      .chain()
      .insertContentAt({ from, to: from + top.nodeSize }, node)
      .run();
  } else {
    editor
      .chain()
      .insertContentAt($from.depth >= 1 ? $from.after(1) : $from.pos, node)
      .run();
  }
}

function escapeAttribute(value: string): string {
  return value.replace(/"/g, '”');
}

/** A link address as typed, made complete; null if it may not be a link. */
export function linkAddress(typed: string): string | null {
  const value = typed.trim();
  if (!value) return null;
  if (/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(value)) return `mailto:${value}`;
  const full = /^[a-z][\w+.-]*:/i.test(value) ? value : `https://${value}`;
  return isAllowedHref(full) ? full : null;
}

function ToolbarButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={active ? 'secondary' : 'ghost'}
      size="icon-sm"
      aria-label={label}
      aria-pressed={active}
      title={label}
      // Keeps the editor's selection while the button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** Autosave this long after the last change. */
export const AUTOSAVE_DELAY_MS = 1000;

/**
 * The newest version of a document deltos as an always editable page (D7):
 * text to edit and blocks to move, delete or change by form. Changes save
 * themselves shortly after typing stops, on the version they started from;
 * the server extends the member's open version or makes the next one. When
 * someone else saved first, the text stays here to be copied.
 */
export default function DeltosEditor({
  version,
  save,
  imageUrl,
  organizationId,
  workspaceId,
  onSaved,
  onRegisterFlush,
  onAsk,
  onShowNewest,
  onDirtyChange,
}: DeltosEditorProps) {
  const { t } = useTranslation('chatKit');
  const codec = useMemo(() => createDeltosCodec(version.body), [version.body]);
  const [status, setStatus] = useState<
    'idle' | 'pending' | 'saving' | 'saved' | 'conflict' | 'failed'
  >('idle');
  const [failure, setFailure] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);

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
  const context = useMemo<DeltosEditorContextValue>(
    () => ({
      components: getComponents(citations),
      citations,
      citationContextVersion: files,
      organizationId,
      workspaceId,
      onAsk,
      resolveImage: createImageResolver(citations, {
        documentImage: (citation) =>
          extractedImageUrl(citation, organizationId, workspaceId),
        webImage: (citation) => imageUrl(citation.display_ref),
      }),
    }),
    [
      getComponents,
      citations,
      files,
      organizationId,
      workspaceId,
      onAsk,
      imageUrl,
    ],
  );

  const slashItems = useMemo<SlashItem[]>(
    () => [
      {
        id: 'heading2',
        label: t('deltos.editor.insertHeading'),
        icon: Heading2,
        run: (editor, range) =>
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .setNode('heading', { level: 2 })
            .run(),
      },
      {
        id: 'heading3',
        label: t('deltos.editor.insertSubheading'),
        icon: Heading3,
        run: (editor, range) =>
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .setNode('heading', { level: 3 })
            .run(),
      },
      {
        id: 'bulletList',
        label: t('deltos.editor.bulletList'),
        icon: List,
        run: (editor, range) =>
          editor.chain().focus().deleteRange(range).toggleBulletList().run(),
      },
      {
        id: 'orderedList',
        label: t('deltos.editor.orderedList'),
        icon: ListOrdered,
        run: (editor, range) =>
          editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
      },
      {
        id: 'quote',
        label: t('deltos.editor.quote'),
        icon: Quote,
        run: (editor, range) =>
          editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
      },
      {
        id: 'table',
        label: t('deltos.editor.table'),
        icon: Table2,
        run: (editor, range) =>
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
            .run(),
      },
      {
        id: 'divider',
        label: t('deltos.editor.divider'),
        icon: Minus,
        run: (editor, range) =>
          editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
      },
      {
        id: 'checklist',
        label: t('deltos.editor.blocks.checklist'),
        icon: CheckSquare,
        run: (editor, range) =>
          insertLayoutBlock(
            editor,
            range,
            `<checklist title="${escapeAttribute(t('deltos.editor.blocks.checklist'))}">\n</checklist>`,
          ),
      },
      {
        id: 'stats',
        label: t('deltos.editor.insertStats'),
        icon: Gauge,
        run: (editor, range) => {
          const stat = `<stat label="${escapeAttribute(t('deltos.editor.blocks.stat'))}" value="–" />`;
          insertLayoutBlock(
            editor,
            range,
            `<grid columns={2}>\n${stat}\n${stat}\n</grid>`,
          );
        },
      },
    ],
    [t],
  );
  const shownItems = useMemo(() => {
    const query = slash?.query.toLowerCase() ?? '';
    return slashItems.filter((item) =>
      item.label.toLowerCase().includes(query),
    );
  }, [slash, slashItems]);

  // The editor's handlers are fixed when it is made; they read these.
  const slashRef = useRef({ slash, shownItems, slashIndex });
  slashRef.current = { slash, shownItems, slashIndex };
  const saveRef = useRef<() => void>(() => undefined);
  const editorRef = useRef<Editor | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  // Autosave: the version the next save builds on, whether edits wait to be
  // saved, the timer and the save running now.
  const baseRef = useRef(version.version);
  const pendingRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);
  const runningRef = useRef<Promise<boolean> | null>(null);
  const editor = useEditor({
    extensions: deltosExtensions(),
    content: codec.doc,
    onUpdate: ({ transaction }) => {
      if (!transaction.docChanged) return;
      pendingRef.current = true;
      dirtyRef.current?.(true);
      setStatus((current) =>
        current === 'conflict' || current === 'failed' ? current : 'pending',
      );
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(
        () => saveRef.current(),
        AUTOSAVE_DELAY_MS,
      );
    },
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: PAGE_CLASS,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('deltos.editor.label'),
      },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's') {
          event.preventDefault();
          saveRef.current();
          return true;
        }
        const current = slashRef.current;
        if (!current.slash || current.shownItems.length === 0) return false;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          const count = current.shownItems.length;
          setSlashIndex((current.slashIndex + step + count) % count);
          return true;
        }
        if (event.key === 'Enter') {
          const item = current.shownItems[current.slashIndex];
          if (item && editorRef.current) {
            item.run(editorRef.current, current.slash);
            setSlash(null);
          }
          return true;
        }
        if (event.key === 'Escape') {
          setSlash(null);
          return true;
        }
        return false;
      },
    },
    onTransaction: ({ editor: changed }) => {
      const found = findSlash(changed, pageRef.current);
      setSlash((previous) =>
        found?.from === previous?.from &&
        found?.query === previous?.query &&
        found?.to === previous?.to
          ? previous
          : found,
      );
    },
  });
  editorRef.current = editor;

  useEffect(() => setSlashIndex(0), [slash?.query, slash?.from]);

  const markdown = useCallback(
    () => (editor ? codec.toMarkdown(editor.getJSON() as JSONContent) : ''),
    [codec, editor],
  );

  /** Saves what is pending; true when nothing is left unsaved. */
  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timerRef.current);
    if (runningRef.current) await runningRef.current;
    if (!editor || !pendingRef.current) return true;
    const run = (async () => {
      pendingRef.current = false;
      setStatus('saving');
      setFailure(null);
      try {
        const result = await save(
          version.deltos_id,
          baseRef.current,
          markdown(),
        );
        baseRef.current = result.version;
        if (!pendingRef.current) {
          setStatus('saved');
          dirtyRef.current?.(false);
        }
        onSaved(result);
        return true;
      } catch (error) {
        // Kept for the next attempt (or the copy button).
        pendingRef.current = true;
        if (statusOf(error) === 409) {
          setStatus('conflict');
        } else {
          setStatus('failed');
          setFailure(statusOf(error) === 422 ? detailOf(error) : null);
        }
        return false;
      }
    })();
    runningRef.current = run;
    const saved = await run;
    runningRef.current = null;
    // Typed while saving: save that too.
    if (saved && pendingRef.current) return flush();
    return saved;
  }, [editor, save, version.deltos_id, markdown, onSaved]);
  saveRef.current = () => {
    // After a conflict nothing more is saved over the newer version.
    if (statusRef.current !== 'conflict') void flush();
  };
  const statusRef = useRef(status);
  statusRef.current = status;
  useEffect(() => {
    onRegisterFlush?.(flush);
  }, [flush, onRegisterFlush]);
  // Leaving the page (closing the panel) saves what is pending.
  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
      if (pendingRef.current) saveRef.current();
    },
    [],
  );

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const applyLink = () => {
    if (!editor || linkDraft === null) return;
    const href = linkAddress(linkDraft);
    if (!href) {
      setLinkInvalid(true);
      return;
    }
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain
        .insertContent({
          type: 'text',
          text: linkDraft.trim(),
          marks: [{ type: 'link', attrs: { href } }],
        })
        .run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    setLinkDraft(null);
    setLinkInvalid(false);
  };

  const removeLink = () => {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkDraft(null);
    setLinkInvalid(false);
  };

  const pickSlash = (item: SlashItem) => {
    if (!editor || !slash) return;
    item.run(editor, slash);
    setSlash(null);
  };

  return (
    <DeltosEditorContext.Provider value={context}>
      <div className="flex min-h-full flex-col">
        <div
          role="toolbar"
          aria-label={t('deltos.editor.toolbar')}
          className="sticky top-0 z-20 flex flex-wrap items-center gap-1 border-b border-border bg-background/95 px-3 py-2 backdrop-blur"
        >
          <ToolbarButton
            label={t('deltos.editor.bold')}
            active={editor?.isActive('bold')}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold />
          </ToolbarButton>
          <ToolbarButton
            label={t('deltos.editor.italic')}
            active={editor?.isActive('italic')}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic />
          </ToolbarButton>
          <ToolbarButton
            label={t('deltos.editor.link')}
            active={editor?.isActive('link') || linkDraft !== null}
            onClick={() => {
              setLinkInvalid(false);
              setLinkDraft((draft) =>
                draft === null
                  ? String(editor?.getAttributes('link')['href'] ?? '')
                  : null,
              );
            }}
          >
            <Link2 />
          </ToolbarButton>
          <ToolbarButton
            label={t('deltos.editor.insertHeading')}
            active={editor?.isActive('heading', { level: 2 })}
            onClick={() =>
              editor?.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            <Heading2 />
          </ToolbarButton>
          <ToolbarButton
            label={t('deltos.editor.bulletList')}
            active={editor?.isActive('bulletList')}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <List />
          </ToolbarButton>
          <ToolbarButton
            label={t('deltos.editor.orderedList')}
            active={editor?.isActive('orderedList')}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered />
          </ToolbarButton>
          <p
            role="status"
            aria-live="polite"
            className="ml-auto whitespace-nowrap text-xs text-muted-foreground"
          >
            {status === 'saving' || status === 'pending'
              ? t('deltos.editor.saving')
              : status === 'saved'
                ? t('deltos.editor.saved')
                : null}
          </p>
          {linkDraft !== null ? (
            <form
              className="flex w-full min-w-0 flex-wrap items-center gap-2 pt-1"
              onSubmit={(event) => {
                event.preventDefault();
                applyLink();
              }}
            >
              <input
                autoFocus
                aria-label={t('deltos.editor.linkAddress')}
                placeholder="https://"
                value={linkDraft}
                onChange={(event) => {
                  setLinkDraft(event.target.value);
                  setLinkInvalid(false);
                }}
                className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm"
              />
              <Button type="submit" size="sm">
                {t('deltos.editor.apply')}
              </Button>
              {editor?.isActive('link') ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={removeLink}
                >
                  {t('deltos.editor.linkRemove')}
                </Button>
              ) : null}
              {linkInvalid ? (
                <p className="w-full text-xs text-destructive">
                  {t('deltos.editor.linkInvalid')}
                </p>
              ) : null}
            </form>
          ) : null}
        </div>
        {status === 'conflict' ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 border-b border-border bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"
          >
            <span className="min-w-0 flex-1">
              {t('deltos.editor.conflict')}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={copyText}
            >
              {copied ? t('deltos.linkCopied') : t('deltos.editor.copyText')}
            </Button>
            {onShowNewest ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onShowNewest}
              >
                {t('deltos.editor.showNewest')}
              </Button>
            ) : null}
          </div>
        ) : status === 'failed' ? (
          <p
            role="alert"
            className="border-b border-border px-4 py-2 text-sm text-destructive"
          >
            {[t('deltos.editor.failed'), failure].filter(Boolean).join(' ')}
          </p>
        ) : null}
        <div
          ref={pageRef}
          className="relative mx-auto w-full max-w-[46rem] px-4 pb-24 pt-8 sm:px-12 sm:pt-16"
        >
          <EditorContent editor={editor} />
          {slash && shownItems.length > 0 ? (
            <div
              role="listbox"
              aria-label={t('deltos.editor.insert')}
              className={`absolute z-30 mt-1 w-60 max-w-[calc(100%-2rem)] ${MENU_SURFACE_CLASS}`}
              style={{
                top: slash.top,
                left: `min(${slash.left}px, calc(100% - 15rem))`,
              }}
            >
              {shownItems.map((item, index) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={index === slashIndex}
                    className={`${MENU_ITEM_CLASS} ${index === slashIndex ? 'bg-zinc-100 dark:bg-zinc-800' : ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pickSlash(item)}
                  >
                    <Icon />
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </DeltosEditorContext.Provider>
  );
}
