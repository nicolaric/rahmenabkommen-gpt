/**
 * The editor's schema (D7): headings, paragraphs, bold, italic, strike, link
 * and code, lists, tables, quotes, rules and code blocks; one atomic node per
 * layout block and one for Markdown kept verbatim, both only at the top level
 * so they stay at the start of a line; citation markers as atomic inline
 * nodes. There is no HTML node: pasted HTML is read into these nodes only,
 * and none of the atomic nodes can be made from HTML.
 */
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from '@tiptap/extension-table';
import {
  mergeAttributes,
  Node,
  ReactNodeViewRenderer,
  type Extensions,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { BlockView, MarkdownSourceView } from './block-view';
import {
  CITATION,
  isAllowedHref,
  LAYOUT_BLOCK,
  MARKDOWN_BLOCK,
  MARKDOWN_INLINE,
} from './markdown';

/** Layout and verbatim blocks may only stand at the top level. */
const DeltosDocumentNode = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block | layout)+',
});

const sourceAttribute = { source: { default: '', rendered: false } };

const LayoutBlock = Node.create({
  name: LAYOUT_BLOCK,
  group: 'layout',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    // `fresh` opens the block's form right after "/" inserted it.
    return { ...sourceAttribute, fresh: { default: false, rendered: false } };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-deltos-block': '' }),
    ];
  },
  renderText({ node }) {
    return String(node.attrs['source'] ?? '');
  },
  addNodeView() {
    return ReactNodeViewRenderer(BlockView);
  },
});

const MarkdownBlock = Node.create({
  name: MARKDOWN_BLOCK,
  group: 'layout',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return sourceAttribute;
  },
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-deltos-markdown': '' }),
    ];
  },
  renderText({ node }) {
    return String(node.attrs['source'] ?? '');
  },
  addNodeView() {
    return ReactNodeViewRenderer(MarkdownSourceView);
  },
});

const Citation = Node.create({
  name: CITATION,
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { label: { default: '', rendered: false } };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-citation': '',
        class:
          'mx-0.5 inline-flex items-center rounded-full bg-muted px-1.5 align-baseline text-xs font-medium text-muted-foreground',
      }),
      String(node.attrs['label'] ?? '').replace(/^\[|\]$/g, ''),
    ];
  },
  renderText({ node }) {
    return String(node.attrs['label'] ?? '');
  },
});

const MarkdownInline = Node.create({
  name: MARKDOWN_INLINE,
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return sourceAttribute;
  },
  parseHTML() {
    return [];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'code',
      mergeAttributes(HTMLAttributes, { 'data-deltos-markdown': '' }),
      String(node.attrs['source'] ?? ''),
    ];
  },
  renderText({ node }) {
    return String(node.attrs['source'] ?? '');
  },
});

/** Keeps the column alignment a Markdown table had. */
const AlignedTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: { default: '', rendered: false },
    };
  },
});

export function deltosExtensions(): Extensions {
  return [
    DeltosDocumentNode,
    StarterKit.configure({
      document: false,
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: 'https',
        protocols: [],
        isAllowedUri: (url) => isAllowedHref(url),
        shouldAutoLink: (url) =>
          /^https:\/\//i.test(url) || !/^[a-z][\w+.-]*:/i.test(url),
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      },
    }),
    AlignedTable.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    LayoutBlock,
    MarkdownBlock,
    Citation,
    MarkdownInline,
  ];
}
