import { Check, Copy } from 'lucide-react';
import * as React from 'react';
import { useCopyToClipboard } from '../../hooks/use-copy-to-clipboard';
import { inkFor, normalizeHexColor } from './color';
import type { ResolvedProps } from './registry';

export { inkFor, normalizeHexColor } from './color';

export type SwatchLabels = {
  copy: (color: string) => string;
  copied: string;
};

const DEFAULT_SWATCH_LABELS: SwatchLabels = {
  copy: (color) => `Copy ${color}`,
  copied: 'Copied',
};

/** Translated swatch labels, provided by the conversation. */
export const SwatchLabelsContext = React.createContext<SwatchLabels>(
  DEFAULT_SWATCH_LABELS,
);

/**
 * One colour of a palette: a tile in the colour with its hex code on it, the
 * colour's name with a copy button, and what it is used for. Swatches sit in
 * a grid, so a palette reads at a glance.
 */
export function SwatchBlock({
  props,
  inline,
}: {
  props: ResolvedProps;
  inline: (text: string) => React.ReactNode;
}) {
  const labels = React.useContext(SwatchLabelsContext);
  const clipboard = useCopyToClipboard();
  const color = normalizeHexColor(props.color);
  const name = typeof props.name === 'string' ? props.name : '';
  const hint = typeof props.hint === 'string' ? props.hint : '';

  // Without a colour there is nothing to preview; the words still read.
  if (!color) {
    return name || hint ? (
      <div className="flex min-w-0 flex-col gap-0.5">
        {name ? <div className="font-medium">{inline(name)}</div> : null}
        {hint ? (
          <div className="text-xs text-muted-foreground">{inline(hint)}</div>
        ) : null}
      </div>
    ) : null;
  }

  const copied = clipboard.isCopied();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div
        role="img"
        aria-label={name ? `${name} ${color}` : color}
        // The ring keeps a colour close to the page's own visible.
        className="flex h-24 items-end rounded-lg p-3 ring-1 ring-inset ring-black/10 dark:ring-white/15"
        style={{ backgroundColor: color, color: inkFor(color) }}
      >
        <span aria-hidden className="font-mono text-sm font-medium">
          {color}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <div className="min-w-0 flex-1 truncate text-sm font-medium">
          {name ? inline(name) : color}
        </div>
        <button
          type="button"
          data-print-hide=""
          onClick={() => void clipboard.copy(color)}
          aria-label={copied ? labels.copied : labels.copy(color)}
          title={copied ? labels.copied : labels.copy(color)}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copied ? (
            <Check aria-hidden className="size-3.5" />
          ) : (
            <Copy aria-hidden className="size-3.5" />
          )}
        </button>
      </div>
      {hint ? (
        <div className="text-xs text-muted-foreground">{inline(hint)}</div>
      ) : null}
    </div>
  );
}
