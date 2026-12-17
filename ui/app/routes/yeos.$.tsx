/**
 * Same-origin proxy in front of eos-api for this public, unauthenticated app.
 * The browser only ever talks to this route — never to eos-api directly — so
 * the organization-scoped service API key never reaches client JS, and every
 * request is pinned to our organization regardless of what the client sends.
 *
 * Only a small allowlist of conversation-related routes is forwarded; this
 * key must not become an open relay to the rest of the API. Same as the
 * yeos.ai demo proxy in project-eos (security-hardening-2026-11 FE-5, 3.4).
 */
import type { Route } from './+types/yeos.$';
import { eosUrl, getEosEnv, UUID } from '../lib/eos.server';
import { getClientIp, getVisitor } from '../lib/visitor.server';

/**
 * Routes the browser may reach, by method. IDs are matched strictly (UUIDs,
 * or the extracted-image id charset), so no allowed path can carry `.`, `..`,
 * `\`, `%`, `?` or `#` — React Router decodes the splat before we see it, and
 * a looser pattern would let encoded traversal reach other API routes with
 * the key.
 */
const ALLOWED_ROUTES: { method: string; path: RegExp }[] = [
  { method: 'POST', path: /^chat\/completions$/ },
  { method: 'POST', path: new RegExp(`^conversations/cancel/${UUID}$`) },
  {
    method: 'POST',
    path: new RegExp(`^conversations/messages/${UUID}/rating$`),
  },
  { method: 'POST', path: /^files\/batch-metadata$/ },
  {
    method: 'GET',
    path: new RegExp(`^files/${UUID}/images/[A-Za-z0-9_-]+$`),
  },
  { method: 'GET', path: new RegExp(`^files/${UUID}/download$`) },
];

function isAllowedRoute(method: string, path: string): boolean {
  const upper = method.toUpperCase();
  return ALLOWED_ROUTES.some(
    (route) => route.method === upper && route.path.test(path),
  );
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
]);

async function forward(request: Request, path: string) {
  if (!isAllowedRoute(request.method, path)) {
    return new Response('Not found', { status: 404 });
  }

  const upstreamUrl = eosUrl(path, new URL(request.url).search);
  if (!upstreamUrl) {
    return new Response('Not found', { status: 404 });
  }

  const { apiKey } = getEosEnv();
  const visitor = getVisitor(request);
  const upstream = await fetch(upstreamUrl, {
    method: request.method,
    headers: {
      'Content-Type': request.headers.get('content-type') ?? 'application/json',
      Accept: request.headers.get('accept') ?? 'application/json',
      Authorization: `Bearer ${apiKey}`,
      // Answers are rendered by our chat UI, so ask for visual blocks.
      'X-Yeos-Inline-UI': '1',
      // yeos keeps each visitor's conversations apart by this id.
      'X-Yeos-Visitor-Id': visitor.visitorId,
      'X-Yeos-Client-Ip': getClientIp(request),
    },
    body: ['GET', 'HEAD'].includes(request.method)
      ? undefined
      : await request.text(),
  });

  const headers = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });
  if (visitor.setCookieHeader) {
    headers.append('Set-Cookie', visitor.setCookieHeader);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}

export async function loader({ request, params }: Route.LoaderArgs) {
  return forward(request, params['*'] ?? '');
}

export async function action({ request, params }: Route.ActionArgs) {
  return forward(request, params['*'] ?? '');
}
