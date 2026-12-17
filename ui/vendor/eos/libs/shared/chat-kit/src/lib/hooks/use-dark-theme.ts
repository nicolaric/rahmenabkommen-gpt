import * as React from 'react';

const isDark = () => document.documentElement.classList.contains('dark');

/** Follows the `dark` class the theme switch sets on the root element. */
export function useDarkTheme(): boolean {
  const [dark, setDark] = React.useState(isDark);
  React.useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);
  return dark;
}
