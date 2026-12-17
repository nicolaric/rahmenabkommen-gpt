import * as React from 'react';

/**
 * Set when a deltos is laid out for its PDF (the document renderer's print
 * bundle). Blocks then draw a still, finished state: charts without
 * animation, and maps as the picture the worker fetched for them instead of
 * the interactive map, since the renderer's browser loads nothing from the
 * network.
 */
export type PrintMode = {
  /** The static picture of a `<map>` block, by `mapPictureKey(raw)`. */
  mapPicture: (raw: string) => string | null;
};

export const PrintContext = React.createContext<PrintMode | null>(null);

export function usePrintMode(): PrintMode | null {
  return React.useContext(PrintContext);
}

/**
 * The key a map block's picture is filed under: its JSON without any
 * whitespace. The worker computes the same key from the stored body
 * (`deltos_print.map_picture_key`).
 */
export function mapPictureKey(raw: string): string {
  return raw.replace(/\s+/g, '');
}
