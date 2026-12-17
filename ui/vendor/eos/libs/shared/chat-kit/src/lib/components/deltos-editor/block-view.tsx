import { NodeSelection } from '@tiptap/pm/state';
import {
  NodeViewWrapper,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  MessageSquareQuote,
  MoreHorizontal,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MENU_ITEM_CLASS,
  MENU_SURFACE_CLASS,
} from '../document-context-picker';
import { GenerativeUiBlock } from '../generative-ui/generative-ui-block';
import { ImageResolverContext } from '../generative-ui/image-block';
import { MessageContent } from '../message-content';
import { blockTag, blockTitle, readChecklist, readStats } from './block-source';
import { ChecklistForm, StatForm } from './block-forms';
import { useDeltosEditorContext } from './editor-context';
import { LAYOUT_BLOCK } from './markdown';

/** Moves the top-level node at `pos` one place up or down. */
export function moveBlock(editor: Editor, pos: number, direction: -1 | 1) {
  const { state } = editor;
  const node = state.doc.nodeAt(pos);
  if (!node) return;
  const $pos = state.doc.resolve(pos);
  const index = $pos.index();
  const parent = $pos.parent;
  const neighbour = index + direction;
  if (neighbour < 0 || neighbour >= parent.childCount) return;
  const other = parent.child(neighbour);
  const tr = state.tr.delete(pos, pos + node.nodeSize);
  const target = direction < 0 ? pos - other.nodeSize : pos + other.nodeSize;
  tr.insert(target, node);
  tr.setSelection(NodeSelection.create(tr.doc, target));
  editor.view.dispatch(tr.scrollIntoView());
}

type FormKind = 'stat' | 'checklist' | null;

function formKind(source: string): FormKind {
  if (readChecklist(source)) return 'checklist';
  return readStats(source).length > 0 ? 'stat' : null;
}

/**
 * A layout block in the editor: drawn with the chat's components, read-only
 * in place, with a drag handle and a menu to move, delete, change it in the
 * chat or, for `<stat>` and `<checklist>`, change it with a small form.
 */
export function BlockView({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const { t } = useTranslation('chatKit');
  const context = useDeltosEditorContext();
  const source = String(node.attrs['source'] ?? '');
  const layout = node.type.name === LAYOUT_BLOCK;
  const kind = layout ? formKind(source) : null;
  const tag = layout ? blockTag(source) : '';
  const name = layout
    ? t(`deltos.editor.blocks.${tag}`, { defaultValue: `<${tag}>` })
    : t('deltos.editor.blocks.markdown');
  const [menuOpen, setMenuOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(
    Boolean(node.attrs['fresh']) && kind !== null,
  );
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (node.attrs['fresh']) updateAttributes({ fresh: false });
    // Only once, when "/" has just inserted the block.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A view can be given another block (after a move); its form and menu
  // belong to the block they were opened for.
  const openedFor = useRef(source);
  useEffect(() => {
    if (openedFor.current === source) return;
    openedFor.current = source;
    setFormOpen(false);
    setMenuOpen(false);
  }, [source]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOutside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [menuOpen]);

  const position = () => {
    const pos = getPos();
    return typeof pos === 'number' ? pos : null;
  };
  const run = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };
  const move = (direction: -1 | 1) => {
    const pos = position();
    if (pos !== null) moveBlock(editor, pos, direction);
  };
  const index = (() => {
    const pos = position();
    return pos === null ? -1 : editor.state.doc.resolve(pos).index();
  })();
  const last = editor.state.doc.childCount - 1;

  return (
    <NodeViewWrapper
      data-deltos-block-view=""
      className={`not-prose group relative my-4 rounded-lg border p-2 transition-colors ${
        selected ? 'border-primary' : 'border-border/60 hover:border-border'
      }`}
    >
      <div
        contentEditable={false}
        className="flex min-w-0 items-center gap-1 pb-1 text-xs text-muted-foreground"
      >
        <button
          type="button"
          data-drag-handle=""
          draggable
          aria-label={t('deltos.editor.drag', { name })}
          title={t('deltos.editor.drag', { name })}
          className="flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md hover:bg-muted active:cursor-grabbing"
        >
          <GripVertical className="pointer-events-none size-4" />
        </button>
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={t('deltos.editor.blockMenu', { name })}
            onClick={() => setMenuOpen((open) => !open)}
            className="flex size-7 items-center justify-center rounded-md hover:bg-muted"
          >
            <MoreHorizontal className="pointer-events-none size-4" />
          </button>
          {menuOpen ? (
            <div
              role="menu"
              aria-label={t('deltos.editor.blockMenu', { name })}
              className={`absolute right-0 top-full z-20 mt-1 w-56 max-w-[calc(100vw-2rem)] ${MENU_SURFACE_CLASS}`}
            >
              {kind ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={run(() => setFormOpen(true))}
                >
                  <SlidersHorizontal className="pointer-events-none" />
                  {t('deltos.editor.editBlock')}
                </button>
              ) : null}
              {context.onAsk ? (
                <button
                  type="button"
                  role="menuitem"
                  className={MENU_ITEM_CLASS}
                  onClick={run(() =>
                    context.onAsk?.(layout ? blockTitle(source) : source),
                  )}
                >
                  <MessageSquareQuote className="pointer-events-none" />
                  {t('deltos.changeInChat')}
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                disabled={index <= 0}
                className={`${MENU_ITEM_CLASS} disabled:opacity-40`}
                onClick={run(() => move(-1))}
              >
                <ArrowUp className="pointer-events-none" />
                {t('deltos.editor.moveUp')}
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={index < 0 || index >= last}
                className={`${MENU_ITEM_CLASS} disabled:opacity-40`}
                onClick={run(() => move(1))}
              >
                <ArrowDown className="pointer-events-none" />
                {t('deltos.editor.moveDown')}
              </button>
              <button
                type="button"
                role="menuitem"
                className={MENU_ITEM_CLASS}
                onClick={run(() => deleteNode())}
              >
                <Trash2 className="pointer-events-none" />
                {t('deltos.editor.deleteBlock')}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {formOpen && kind ? (
        <div contentEditable={false} className="pb-2">
          {kind === 'stat' ? (
            <StatForm
              source={source}
              onApply={(next) => {
                updateAttributes({ source: next });
                setFormOpen(false);
              }}
              onCancel={() => setFormOpen(false)}
            />
          ) : (
            <ChecklistForm
              source={source}
              onApply={(next) => {
                updateAttributes({ source: next });
                setFormOpen(false);
              }}
              onCancel={() => setFormOpen(false)}
            />
          )}
        </div>
      ) : null}
      {/* Read-only in place: the block is changed through its menu. Controls
          that only view the block (a map's full screen) mark themselves with
          data-block-action and stay clickable. */}
      <div
        contentEditable={false}
        className="pointer-events-none min-w-0 select-none [&_[data-block-action]]:pointer-events-auto"
      >
        <ImageResolverContext.Provider value={context.resolveImage}>
          {layout ? (
            <GenerativeUiBlock
              source={source}
              components={context.components}
            />
          ) : (
            <div className="prose prose-zinc max-w-none dark:prose-invert">
              <MessageContent
                content={source}
                citations={context.citations}
                components={context.components}
                citationContextVersion={context.citationContextVersion}
                organizationId={context.organizationId}
                workspaceId={context.workspaceId}
              />
            </div>
          )}
        </ImageResolverContext.Provider>
      </div>
    </NodeViewWrapper>
  );
}

/** Markdown kept verbatim: shown as the chat shows it, moved like a block. */
export const MarkdownSourceView = BlockView;
