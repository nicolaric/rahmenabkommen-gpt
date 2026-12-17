/**
 * The colour as `#RRGGBB`, or null. Only hex colours reach the page's style,
 * so a prop can never carry other CSS (`red; background: url(…)`).
 */
export function normalizeHexColor(color: unknown): string | null {
  if (typeof color !== 'string') return null;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const digits =
    match[1].length === 3
      ? [...match[1]].map((digit) => digit + digit).join('')
      : match[1];
  return `#${digits.toUpperCase()}`;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const LIGHT_INK = '#FFFFFF';
const DARK_INK = '#111827';

/** White or near-black, whichever reads better on `hex` (WCAG contrast). */
export function inkFor(hex: string): string {
  const luminance = relativeLuminance(hex);
  const onLight = (luminance + 0.05) / (relativeLuminance(DARK_INK) + 0.05);
  const onDark = 1.05 / (luminance + 0.05);
  return onDark >= onLight ? LIGHT_INK : DARK_INK;
}
