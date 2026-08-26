// DelayVector authentication boundary — pure, dependency-free helpers shared by
// proxy.ts, the server guards (lib/delayvector-guard.ts) and the login page.
// No next/* imports: safe for vitest, the proxy runtime and client bundles.

export const DELAYVECTOR_SLUG = 'delayvector';

/** Request header proxy.ts sets so server guards can rebuild a safe return path. */
export const DV_PATH_HEADER = 'x-dv-request-path';

/**
 * Hostnames that serve the DelayVector site. Comma-separated DELAYVECTOR_HOSTS
 * overrides the default production domain; matching is done after normalizeHostname.
 */
export function delayVectorHosts(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.DELAYVECTOR_HOSTS;
  const list = (raw ? raw.split(',') : ['delayvector.com'])
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : ['delayvector.com'];
}

/** Lowercase, strip port and a leading "www." — same normalization as lib/site-host.ts. */
export function normalizeHostname(host: string | null | undefined): string {
  if (!host) return '';
  return host.split(':')[0].trim().toLowerCase().replace(/^www\./, '');
}

/** True when the request Host serves DelayVector (delayvector.com / www.delayvector.com). */
export function isDelayVectorHost(host: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const hostname = normalizeHostname(host);
  if (!hostname) return false;
  return delayVectorHosts(env).includes(hostname);
}

/**
 * Paths that must stay reachable without a session on DelayVector hosts:
 * the login flow itself, the existing invite flow, and /health for deployment checks.
 */
export function isDelayVectorPublicPath(pathname: string): boolean {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return path === '/login' || path === '/accept-invite' || path === '/health';
}

/**
 * Validate a post-login return path. Only same-site absolute paths are allowed:
 * rejects protocol-relative URLs ("//evil.com"), backslash tricks, schemes and
 * control characters, so the login redirect can never become an open redirect.
 */
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  if (/[\\<>"']/.test(raw)) return null;
  if (/[\x00-\x1f\x7f]/.test(raw)) return null;
  return raw;
}

/** Login URL preserving the originally requested path (+ query) as a safe `next` param. */
export function buildLoginPath(pathname: string, search = ''): string {
  const target = safeReturnPath(`${pathname}${search}`);
  if (!target || target === '/') return '/login';
  return `/login?next=${encodeURIComponent(target)}`;
}
