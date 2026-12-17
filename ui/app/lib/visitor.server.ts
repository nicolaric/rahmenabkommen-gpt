/**
 * Visitors are told apart by a random id in an httpOnly cookie. Every
 * visitor's questions reach yeos with the same server-side key, so yeos uses
 * this id to keep each visitor's conversations their own (yeos
 * security-hardening-2026-11 3.4; same as the yeos.ai demo). The id carries no
 * personal data and is not signed: it only needs to be unguessable, and a
 * visitor who picks their own id gains nothing but a fresh, empty set of
 * conversations.
 */
const COOKIE_NAME = 'yeos_visitor';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const VISITOR_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

/**
 * The request's visitor id, or a new one when the cookie is missing or
 * malformed. `setCookieHeader` is set for a new id and must be sent back
 * with the response.
 */
export function getVisitor(request: Request): {
  visitorId: string;
  setCookieHeader?: string;
} {
  const existing = readCookie(request.headers.get('Cookie'), COOKIE_NAME);
  if (existing && VISITOR_ID_PATTERN.test(existing)) {
    return { visitorId: existing };
  }
  const visitorId = crypto.randomUUID();
  const attributes = [
    `${COOKIE_NAME}=${visitorId}`,
    'Path=/',
    `Max-Age=${MAX_AGE_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (process.env.NODE_ENV === 'production') attributes.push('Secure');
  return { visitorId, setCookieHeader: attributes.join('; ') };
}

/**
 * The browser's IP as seen by nginx: X-Real-IP when nginx sets it, else the
 * last X-Forwarded-For hop (nginx appends the connection address; earlier hops
 * come from the client and could be forged).
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers
    .get('x-forwarded-for')
    ?.split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
  return forwarded?.[forwarded.length - 1] ?? '127.0.0.1';
}
