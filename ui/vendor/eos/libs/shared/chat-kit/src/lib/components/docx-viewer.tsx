import { apiFetchBlob } from '@yeos/data-access/api';
import { Button, buttonVariants, Spinner } from '@yeos/shared/ui';
import { renderAsync } from 'docx-preview';
import { Download, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Space kept free beside a page when it is scaled down to fit the viewer.
const PAGE_GUTTER_X = 32;

const RENDER_OPTIONS = {
  // An altChunk is raw HTML embedded in the document; docx-preview puts it in
  // a same-origin iframe via `srcdoc`, so its scripts would run in the app.
  renderAltChunks: false,
  // Embedded fonts are declared with @font-face, which browsers ignore inside
  // a shadow root; skip decoding them.
  ignoreFonts: true,
  // Data URLs instead of object URLs the library never revokes.
  useBase64URL: true,
  breakPages: true,
  inWrapper: true,
} as const;

const SAFE_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

// docx-preview names only the document's own font (often an Office font such
// as Calibri, Cambria or Aptos). Where that is not installed the browser
// falls back to its default, Times New Roman, so each declaration gets a
// stack of look-alikes that are.
// Geist is the app's own font (libs/shared/styles), so it is always loaded:
// a document whose font is missing shows Geist rather than Times New Roman.
const SERIF_FALLBACK =
  "Cambria, Caladea, Georgia, Geist, 'Times New Roman', serif";
const MONO_FALLBACK = "Consolas, Menlo, 'Courier New', monospace";
const SANS_FALLBACK =
  "Geist, Calibri, Carlito, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const SERIF_FONT =
  /cambria|caladea|times|georgia|garamond|palatino|antiqua|bookman|baskerville|constantia|century|minion|serif$/i;
// Sans serif families whose names contain a serif keyword above, such as
// Century Gothic (a geometric sans) next to Century Schoolbook (a serif).
const SANS_FONT = /sans|gothic|grotesk/i;
const MONO_FONT = /courier|consolas|menlo|mono/i;
// Free fonts drawn on the same metrics as the Office font, so line breaks and
// table widths match Word. Listed first: a generic look-alike would reflow.
const METRIC_SUBSTITUTES: [RegExp, string][] = [
  [/^(arial|helvetica)\b/i, "'Liberation Sans', Arimo"],
  [/^times( new roman)?\b/i, "'Liberation Serif', Tinos"],
  [/^courier( new)?\b/i, "'Liberation Mono', Cousine"],
  [/^calibri\b/i, 'Carlito'],
  [/^cambria\b/i, 'Caladea'],
  // Century Gothic shares ITC Avant Garde Gothic's metrics; URW Gothic and
  // TeX Gyre Adventor are free fonts drawn on them.
  [/^century gothic\b/i, "'URW Gothic', 'TeX Gyre Adventor'"],
];
// Symbol fonts map their glyphs onto private-use code points (U+F020–U+F0FF).
// A browser without the font draws whatever another font put there (on Linux
// often an icon from a Nerd Font), so such text is rewritten to Unicode and
// set in an ordinary font.
const SYMBOL_FONT = /^(symbol|wingdings\s*\d?|webdings)$/i;
const SYMBOL_GLYPH = /[-]/g;
const SYMBOL_GLYPHS: Record<string, string> = {
  '': '•', // Symbol: bullet
  '': '●', // Wingdings: black circle
  '': '■', // Wingdings: black square
  '': '❑', // Wingdings: shadowed square
  '': '❖', // Wingdings: diamond minus x
  '': '▪', // Wingdings: small square
  '': '➢', // Wingdings: arrowhead
  '': '➔', // Wingdings: arrow
  '': '✓', // Wingdings: check mark
};
// `font-family` itself, and the theme font variables docx-preview defines.
const FONT_DECLARATION = /(font-family|--docx-[\w-]+-font)(\s*:\s*)([^;}]+)/g;

function fallbackFor(font: string) {
  const generic = MONO_FONT.test(font)
    ? MONO_FALLBACK
    : SERIF_FONT.test(font) && !SANS_FONT.test(font)
      ? SERIF_FALLBACK
      : SANS_FALLBACK;
  const substitute = METRIC_SUBSTITUTES.find(([pattern]) =>
    pattern.test(font),
  )?.[1];
  return substitute ? `${substitute}, ${generic}` : generic;
}

/** Replaces symbol-font private-use glyphs with their Unicode equivalents. */
export function withUnicodeSymbols(text: string) {
  return text.replace(SYMBOL_GLYPH, (glyph) => SYMBOL_GLYPHS[glyph] ?? '•');
}

/** Appends a fallback stack to each font named in a block of CSS. */
export function withFontFallbacks(css: string) {
  return css.replace(
    FONT_DECLARATION,
    (declaration, property, colon, value) => {
      const fonts = value.trim();
      // A theme variable on its own already carries the stack added to the
      // variable's definition.
      if (/^var\([^)]*\)$/.test(fonts)) return declaration;
      const first = fonts.split(',')[0].replace(/['"]/g, '').trim();
      const trailing = value.slice(value.trimEnd().length);
      // Its glyphs are rewritten to Unicode, which the symbol font itself
      // would draw wrongly where it is installed.
      if (SYMBOL_FONT.test(first)) {
        return `${property}${colon}${SANS_FALLBACK}${trailing}`;
      }
      return `${property}${colon}${fonts}, ${fallbackFor(first)}${trailing}`;
    },
  );
}

export function addFontFallbacks(container: HTMLElement) {
  for (const style of container.querySelectorAll('style')) {
    // List bullets are generated `content` in the stylesheet.
    style.textContent = withFontFallbacks(
      withUnicodeSymbols(style.textContent ?? ''),
    );
  }
  for (const element of container.querySelectorAll('[style*="font-family"]')) {
    const css = element.getAttribute('style') ?? '';
    const font = /font-family\s*:\s*['"]?([^,;'"]+)/i.exec(css)?.[1].trim();
    if (font && SYMBOL_FONT.test(font)) {
      // Inline symbols (w:sym) are text in an element set in the symbol font.
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        node.textContent = withUnicodeSymbols(node.textContent ?? '');
      }
    }
    element.setAttribute('style', withFontFallbacks(css));
  }
}

type DocxViewerProps = {
  fileUrl: string;
  onClose: () => void;
  fileName: string;
};

/**
 * Word documents rendered to HTML in the browser with docx-preview.
 *
 * The output lives in a shadow root: the stylesheet docx-preview generates is
 * built from the document's own style names and values, and must not be able
 * to restyle the app around it.
 */
export default function DocxViewer({
  fileUrl,
  onClose,
  fileName,
}: DocxViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    const styleContainer = document.createElement('div');
    const bodyContainer = document.createElement('div');
    // After docx-preview's own stylesheet so it wins: let the viewer's
    // background show around the pages, as in the PDF viewer.
    const overrides = document.createElement('style');
    overrides.textContent = '.docx-wrapper { background: transparent; }';
    root.replaceChildren(styleContainer, bodyContainer, overrides);

    const controller = new AbortController();
    setStatus('loading');
    apiFetchBlob(fileUrl, { signal: controller.signal })
      .then((blob) =>
        renderAsync(blob, bodyContainer, styleContainer, RENDER_OPTIONS),
      )
      .then(() => {
        if (controller.signal.aborted) return;
        addFontFallbacks(styleContainer);
        addFontFallbacks(bodyContainer);
        neutraliseLinks(bodyContainer);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });

    return () => controller.abort();
  }, [fileUrl]);

  // Pages keep their real size (A4 is ~794px wide); on narrower screens the
  // whole wrapper is zoomed out so a full page width stays visible.
  useEffect(() => {
    const scroller = scrollRef.current;
    const root = hostRef.current?.shadowRoot;
    if (status !== 'ready' || !scroller || !root) return;

    const wrapper = root.querySelector<HTMLElement>('.docx-wrapper');
    const page = root.querySelector<HTMLElement>('section.docx');
    if (!wrapper || !page) return;

    const fit = () => {
      wrapper.style.zoom = '';
      const available = scroller.clientWidth - PAGE_GUTTER_X;
      const pageWidth = page.offsetWidth;
      if (pageWidth > available && available > 0) {
        wrapper.style.zoom = String(available / pageWidth);
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [status]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-slate-900 flex flex-col h-dvh"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="h-14 bg-background text-foreground border-b border-border flex items-center justify-between gap-2 px-4 shrink-0">
        <span className="truncate font-medium">{fileName}</span>
        <div className="flex items-center gap-2">
          {/* A plain anchor: rendered through Button it would be announced as
              a button rather than a download link. */}
          <a
            href={fileUrl}
            download={fileName}
            aria-label="Download"
            className={buttonVariants({ size: 'icon', variant: 'outline' })}
          >
            <Download />
          </a>
          <Button
            onClick={onClose}
            size="icon"
            variant="outline"
            aria-label="Close"
          >
            <X />
          </Button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 bg-muted overflow-auto"
      >
        {status === 'loading' ? (
          <div className="flex justify-center p-8">
            <Spinner className="h-6 w-6 text-muted-foreground" />
          </div>
        ) : null}
        {status === 'error' ? (
          <p className="p-4 text-sm text-muted-foreground">
            This document could not be displayed.
          </p>
        ) : null}
        <div ref={hostRef} hidden={status !== 'ready'} />
      </div>
    </div>,
    document.body,
  );
}

/**
 * Hyperlink targets come straight from the document's relationships. Keep web
 * and mail links (opened in a new tab), drop everything else -- `javascript:`
 * URLs included.
 */
export function neutraliseLinks(container: ParentNode) {
  for (const link of container.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    let protocol: string | null = null;
    try {
      protocol = new URL(href).protocol;
    } catch {
      // Relative or malformed; bookmarks and the like have nowhere to go.
    }
    if (protocol && SAFE_LINK_PROTOCOLS.has(protocol)) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    } else {
      link.removeAttribute('href');
    }
  }
}
