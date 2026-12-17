/**
 * Umami web analytics, self-hosted in the cluster (monitoring/umami), shared
 * by landing-ui, chat-ui and app-ui.
 *
 * Umami sets no cookies and stores no personal data (visitors are counted by a
 * salted daily hash), so it runs without the consent banner: unlike Google
 * Analytics it sees every visitor. Each site serves the tracker and the
 * collection endpoint as first-party paths (/stats/y.js, /stats/api/send),
 * which the ingress forwards to Umami; the CSP's 'self' covers both.
 */

/** Website IDs, created in Umami with these exact IDs. */
export const UMAMI_WEBSITES = {
  landing: {
    id: '071fdaaf-0a96-4fab-8c22-f53d62bef198',
    domains: ['yeos.ai', 'www.yeos.ai'],
  },
  chat: {
    id: 'ca20559b-f59c-482a-a8f6-797fc86e599f',
    domains: ['chat.yeos.ai'],
  },
  app: {
    id: '76c5c1e7-4d83-4729-ac67-1af3f619d8c9',
    domains: ['cloud.yeos.ai'],
  },
} as const;

export type UmamiSite = keyof typeof UMAMI_WEBSITES;

export const UMAMI_SCRIPT_PATH = '/stats/y.js';

/** The only query parameters that reach Umami: campaign attribution. */
const KEPT_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'ref',
]);

// chat-ui's public links (/s/:token shared chats, /d/:token shared deltos):
// the token opens the page, so it must never reach analytics.
const SHARE_LINK = /^\/(s|d)\/[^/]+/;

const UUID_SEGMENT =
  /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi;

/**
 * The page URL as Umami may store it: UTM parameters only (no auth codes,
 * tokens or search terms), no fragment, and IDs in the path replaced by
 * `:id` so every conversation or document page counts as one page.
 */
export function sanitizeTrackedUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw, 'https://placeholder.invalid');
  } catch {
    return raw;
  }
  const params = new URLSearchParams();
  url.searchParams.forEach((value, key) => {
    if (KEPT_PARAMS.has(key.toLowerCase())) params.append(key, value);
  });
  const search = params.toString();
  const path = url.pathname
    .replace(SHARE_LINK, '/$1/:token')
    .replace(UUID_SEGMENT, '/:id');
  const absolute = /^[a-z][a-z\d+.-]*:/i.test(raw);
  return `${absolute ? url.origin : ''}${path}${search ? `?${search}` : ''}`;
}

type UmamiPayload = { url?: string; title?: string; [key: string]: unknown };

/**
 * The payload with its URL sanitized; on a shared link also without the page
 * title, which is the shared chat's or deltos's own title.
 */
export function sanitizePayload(payload: UmamiPayload): UmamiPayload {
  const url = payload.url ? sanitizeTrackedUrl(payload.url) : payload.url;
  const shared = url ? /\/(s|d)\/:token(\/|$|\?)/.test(url) : false;
  return {
    ...payload,
    url,
    ...(shared && 'title' in payload ? { title: 'yeos' } : {}),
  };
}
type EventData = Record<string, string | number | boolean>;
type UmamiWindow = {
  umami?: { track: (name: string, data?: EventData) => void };
  __yeosUmamiBeforeSend?: (type: string, payload: UmamiPayload) => UmamiPayload;
};

const BEFORE_SEND = '__yeosUmamiBeforeSend';

/**
 * Loads the tracker once. It then records the page view and every client-side
 * navigation itself. Off the production domains (localhost, previews) and
 * for browsers sending Do Not Track it stays silent.
 */
export function loadUmami(site: UmamiSite): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('yeos-umami')) return;
  const { id, domains } = UMAMI_WEBSITES[site];

  (window as unknown as UmamiWindow)[BEFORE_SEND] = (_type, payload) =>
    payload?.url ? sanitizePayload(payload) : payload;

  const script = document.createElement('script');
  script.id = 'yeos-umami';
  script.defer = true;
  script.src = UMAMI_SCRIPT_PATH;
  script.setAttribute('data-website-id', id);
  script.setAttribute('data-domains', domains.join(','));
  script.setAttribute('data-exclude-hash', 'true');
  script.setAttribute('data-do-not-track', 'true');
  script.setAttribute('data-before-send', BEFORE_SEND);
  script.onload = flushPending;
  document.head.appendChild(script);
}

const MAX_PENDING = 20;
const pending: Array<[string, EventData | undefined]> = [];

function flushPending(): void {
  const umami = (window as unknown as UmamiWindow).umami;
  if (!umami) return;
  for (const [name, data] of pending.splice(0)) umami.track(name, data);
}

/**
 * Records a named event. Events from before the tracker has loaded (a signup
 * reported on the very first render) are sent once it has.
 */
export function trackUmamiEvent(name: string, data?: EventData): void {
  if (typeof window === 'undefined') return;
  const umami = (window as unknown as UmamiWindow).umami;
  if (umami) umami.track(name, data);
  else if (pending.length < MAX_PENDING) pending.push([name, data]);
}

export const UMAMI_SEND_PATH = '/stats/api/send';

const TRACKED_HOSTS: ReadonlySet<string> = new Set(
  Object.values(UMAMI_WEBSITES).flatMap(({ domains }) => domains),
);

function hasDoNotTrack(): boolean {
  const nav = navigator as Navigator & { msDoNotTrack?: string };
  const win = window as unknown as { doNotTrack?: string };
  const dnt = nav.doNotTrack || win.doNotTrack || nav.msDoNotTrack;
  return dnt === '1' || dnt === 'yes';
}

function trackingDisabledLocally(): boolean {
  try {
    return !!localStorage.getItem('umami.disabled');
  } catch {
    return false;
  }
}

/**
 * Records an event on another site's Umami website, e.g. app-ui reporting
 * the registration steps to yeos.ai's website.
 *
 * Umami derives the visitor from website, IP, user agent and a monthly salt
 * (not the hostname), so the event joins the same visitor who clicked a
 * register button on yeos.ai, and the landing website's funnels can follow
 * them past the auth pages without any tracking on auth.yeos.ai.
 *
 * Sent with its own request rather than through the loaded tracker: the
 * tracker keeps one session token for its own website, and an event for
 * another website would replace it and split the current site's visits.
 * Same conditions as the tracker: production domains only, no Do Not Track.
 */
export function trackUmamiEventOn(
  site: UmamiSite,
  name: string,
  data?: EventData,
): void {
  if (typeof window === 'undefined') return;
  const { hostname } = window.location;
  if (!TRACKED_HOSTS.has(hostname) || hasDoNotTrack()) return;
  if (trackingDisabledLocally()) return;

  const payload = {
    website: UMAMI_WEBSITES[site].id,
    hostname,
    url: sanitizeTrackedUrl(window.location.href),
    title: sanitizePayload({
      url: window.location.href,
      title: document.title,
    }).title,
    language: navigator.language,
    screen: `${window.screen.width}x${window.screen.height}`,
    name,
    ...(data && { data }),
  };
  fetch(UMAMI_SEND_PATH, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'event', payload }),
  }).catch(() => {
    /* analytics must never break the page */
  });
}
