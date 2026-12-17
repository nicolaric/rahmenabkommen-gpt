import { createCookieSessionStorage } from 'react-router';
import type { Theme as RemixTheme, ThemeSessionResolver } from 'remix-themes';
import { isTheme, type Theme } from './theme-provider';

const SYSTEM_COOKIE_VALUE = 'system';

const sessionStorage = createCookieSessionStorage({
  cookie: {
    name: '__eos_theme',
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secrets: [process.env['SESSION_SECRET'] ?? 'secret'],
    secure: process.env['NODE_ENV'] === 'production',
    maxAge: 60 * 60 * 24 * 365,
  },
});

/**
 * Compatible with `remix-themes`'s `ThemeSessionResolver` interface (used by
 * `/action/set-theme` routes and `siworks-ui`) without importing `remix-themes`
 * at runtime.
 */
export const themeSessionResolver: ThemeSessionResolver = async (
  request: Request,
) => {
  const session = await sessionStorage.getSession(
    request.headers.get('Cookie'),
  );
  return {
    getTheme: (): RemixTheme | null => {
      const value = session.get('theme');
      return isTheme(value) ? (value as RemixTheme) : null;
    },
    setTheme: (theme: RemixTheme) => session.set('theme', theme),
    commit: () => sessionStorage.commitSession(session),
    destroy: () => sessionStorage.destroySession(session),
  };
};

export type ThemeCookieState =
  | { kind: 'theme'; theme: Theme }
  | { kind: 'system' }
  | { kind: 'missing' };

/**
 * Inspect the `__eos_theme` cookie cache. Distinguishes an explicit user theme
 * (`light` / `dark`), a cached system-default marker (`system`), and an absent
 * cookie (`missing`, meaning the server should consult the user profile).
 */
export async function readThemeCookieState(
  request: Request,
): Promise<ThemeCookieState> {
  const session = await sessionStorage.getSession(
    request.headers.get('Cookie'),
  );
  const raw = session.get('theme');
  if (isTheme(raw)) {
    return { kind: 'theme', theme: raw };
  }
  if (raw === SYSTEM_COOKIE_VALUE) {
    return { kind: 'system' };
  }
  return { kind: 'missing' };
}

/** Return the explicit theme cached in `__eos_theme`, or `null` for system. */
export async function resolveCookieTheme(
  request: Request,
): Promise<Theme | null> {
  const state = await readThemeCookieState(request);
  return state.kind === 'theme' ? state.theme : null;
}

/**
 * Serialize a `Set-Cookie` header caching the user's theme preference (or
 * `null` to cache that the user follows OS preferences so SSR does not refetch
 * their profile on every request).
 */
export async function commitThemeCookie(
  request: Request,
  theme: Theme | null,
): Promise<string> {
  const session = await sessionStorage.getSession(
    request.headers.get('Cookie'),
  );
  session.set('theme', theme ?? SYSTEM_COOKIE_VALUE);
  return sessionStorage.commitSession(session);
}

/** Serialize a `Set-Cookie` header clearing any cached theme cookie. */
export async function clearThemeCookie(request: Request): Promise<string> {
  const session = await sessionStorage.getSession(
    request.headers.get('Cookie'),
  );
  return sessionStorage.destroySession(session);
}
