import type { Theme as RemixTheme } from 'remix-themes';
import { Theme } from './theme-provider';

export function getInitialThemeFromDom(): RemixTheme | null {
  if (document.documentElement.classList.contains('dark')) {
    return Theme.DARK as RemixTheme;
  }

  if (document.documentElement.classList.contains('light')) {
    return Theme.LIGHT as RemixTheme;
  }

  return null;
}
