import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export const Theme = {
  LIGHT: 'light',
  DARK: 'dark',
} as const;

export type Theme = (typeof Theme)[keyof typeof Theme];

export type ThemeDefinedBy = 'USER' | 'SYSTEM';

export type SetThemeOptions = {
  /** POST the change to `themeAction` when provided. Defaults to `true`. */
  persist?: boolean;
};

export type SetTheme = (
  value: Theme | null | ((current: Theme | null) => Theme | null),
  options?: SetThemeOptions,
) => void;

export type ThemeContextValue = [
  Theme | null,
  SetTheme,
  { definedBy: ThemeDefinedBy },
];

export function isTheme(value: unknown): value is Theme {
  return value === Theme.LIGHT || value === Theme.DARK;
}

const PREFERS_DARK_MQ = '(prefers-color-scheme: dark)';
const BROADCAST_CHANNEL = 'eos-theme';

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
ThemeContext.displayName = 'ThemeContext';

function getPreferredTheme(): Theme {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return Theme.LIGHT;
  }
  return window.matchMedia(PREFERS_DARK_MQ).matches ? Theme.DARK : Theme.LIGHT;
}

function applyThemeToDocument(theme: Theme, definedBy: ThemeDefinedBy): void {
  if (typeof document === 'undefined') return;
  const cl = document.documentElement.classList;
  cl.remove(theme === Theme.DARK ? Theme.LIGHT : Theme.DARK);
  cl.add(theme);

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="color-scheme"]',
  );
  if (meta) {
    meta.content =
      definedBy === 'USER'
        ? theme
        : theme === Theme.DARK
          ? 'dark light'
          : 'light dark';
  }
}

export type ThemeProviderProps = {
  children: ReactNode;
  specifiedTheme: Theme | null;
  themeAction?: string;
};

export function ThemeProvider({
  children,
  specifiedTheme,
  themeAction,
}: ThemeProviderProps) {
  const normalizedSpecified = isTheme(specifiedTheme) ? specifiedTheme : null;
  const [theme, setThemeState] = useState<Theme | null>(() => {
    if (normalizedSpecified) return normalizedSpecified;
    if (typeof window === 'undefined') return null;
    return getPreferredTheme();
  });
  const [definedBy, setDefinedBy] = useState<ThemeDefinedBy>(
    normalizedSpecified ? 'USER' : 'SYSTEM',
  );

  // Sync when the server loader provides a different specifiedTheme (e.g. after
  // login, logout, or profile revalidation).
  const prevSpecifiedRef = useRef<Theme | null>(normalizedSpecified);
  useEffect(() => {
    if (prevSpecifiedRef.current === normalizedSpecified) return;
    prevSpecifiedRef.current = normalizedSpecified;
    if (normalizedSpecified) {
      setThemeState(normalizedSpecified);
      setDefinedBy('USER');
    } else {
      setThemeState(getPreferredTheme());
      setDefinedBy('SYSTEM');
    }
  }, [normalizedSpecified]);

  // Keep <html class> and <meta name="color-scheme"> synchronized on the client.
  useEffect(() => {
    if (!theme) return;
    applyThemeToDocument(theme, definedBy);
  }, [theme, definedBy]);

  // Follow OS prefers-color-scheme live whenever no explicit theme is set.
  useEffect(() => {
    if (definedBy !== 'SYSTEM' || typeof window === 'undefined') return;
    if (!window.matchMedia) return;
    const mq = window.matchMedia(PREFERS_DARK_MQ);
    const sync = (matchesDark: boolean) => {
      setThemeState(matchesDark ? Theme.DARK : Theme.LIGHT);
    };
    sync(mq.matches);
    const onChange = (event: MediaQueryListEvent) => sync(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [definedBy]);

  // Synchronize explicit theme changes across open tabs on the same origin.
  const channelRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
      return;
    }
    const channel = new BroadcastChannel(BROADCAST_CHANNEL);
    channelRef.current = channel;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        theme?: unknown;
        definedBy?: ThemeDefinedBy;
      } | null;
      if (!data || !isTheme(data.theme)) return;
      setThemeState(data.theme);
      setDefinedBy(data.definedBy === 'SYSTEM' ? 'SYSTEM' : 'USER');
    };
    channel.addEventListener('message', onMessage);
    return () => {
      channel.removeEventListener('message', onMessage);
      channel.close();
      channelRef.current = null;
    };
  }, []);

  const setTheme: SetTheme = useCallback(
    (value, options) => {
      const nextTheme = typeof value === 'function' ? value(theme) : value;
      const shouldPersist = options?.persist !== false && Boolean(themeAction);

      if (nextTheme === null) {
        const preferred = getPreferredTheme();
        setThemeState(preferred);
        setDefinedBy('SYSTEM');
        applyThemeToDocument(preferred, 'SYSTEM');
        channelRef.current?.postMessage({
          theme: preferred,
          definedBy: 'SYSTEM',
        });
        if (shouldPersist && themeAction) {
          void fetch(themeAction, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ theme: null }),
          });
        }
        return;
      }

      if (!isTheme(nextTheme)) return;
      setThemeState(nextTheme);
      setDefinedBy('USER');
      applyThemeToDocument(nextTheme, 'USER');
      channelRef.current?.postMessage({ theme: nextTheme, definedBy: 'USER' });
      if (shouldPersist && themeAction) {
        void fetch(themeAction, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ theme: nextTheme }),
        });
      }
    },
    [theme, themeAction],
  );

  const contextValue = useMemo<ThemeContextValue>(
    () => [theme, setTheme, { definedBy }],
    [theme, setTheme, definedBy],
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}

export function useOptionalTheme(): ThemeContextValue | null {
  return useContext(ThemeContext) ?? null;
}

/**
 * Inline script executed synchronously inside `<head>` before first paint when
 * the server has no explicit user theme (`ssrTheme={false}`). Applies `.dark`
 * or `.light` from `prefers-color-scheme` so there is no light/dark flash.
 */
const CLIENT_THEME_SCRIPT = `(() => {
  const theme = window.matchMedia(${JSON.stringify(PREFERS_DARK_MQ)}).matches
    ? 'dark'
    : 'light';
  const cl = document.documentElement.classList;
  if (!cl.contains('light') && !cl.contains('dark')) {
    cl.add(theme);
  }
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme === 'dark' ? 'dark light' : 'light dark';
  }
})();`;

export type PreventFlashOnWrongThemeProps = {
  ssrTheme: boolean;
  nonce?: string;
};

/**
 * Render inside `<head>` to keep browser chrome (`color-scheme`) aligned with
 * the active theme and prevent a flash of wrong theme when following OS
 * preferences.
 */
export function PreventFlashOnWrongTheme({
  ssrTheme,
  nonce,
}: PreventFlashOnWrongThemeProps) {
  const context = useOptionalTheme();
  const theme = context?.[0] ?? null;
  const definedBy = context?.[2].definedBy ?? 'SYSTEM';
  const colorScheme =
    definedBy === 'USER' && theme
      ? theme
      : theme === Theme.DARK
        ? 'dark light'
        : 'light dark';

  return (
    <>
      <meta name="color-scheme" content={colorScheme} />
      {ssrTheme ? null : (
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: CLIENT_THEME_SCRIPT }}
          suppressHydrationWarning
        />
      )}
    </>
  );
}
