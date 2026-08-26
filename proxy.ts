import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isSessionTokenShape } from './lib/session-token';
import {
  buildLoginPath,
  DV_PATH_HEADER,
  isDelayVectorHost,
  isDelayVectorPublicPath,
} from './lib/delayvector-auth';

/**
 * DelayVector authentication boundary — the optimistic layer.
 *
 * The authoritative checks live in lib/delayvector-guard.ts inside every
 * protected page and route handler (per the Next.js proxy guidance). This proxy
 * only short-circuits obviously unauthenticated requests on DelayVector hosts
 * and stamps the original path so the server guard can build a safe return URL.
 * Freqdom/K-LUV hosts pass straight through: their catalogue stays public.
 *
 * The session check here is only the opaque token's shape (no DB): any
 * well-formed token passes this layer, while unknown, expired and — crucially
 * — revoked (signed-out) tokens are rejected by getCurrentUser() in the
 * server guards, which resolve the session through the auth_sessions table.
 */
export function proxy(request: NextRequest) {
  // Host header in production; nextUrl.host is the same value and a safe fallback.
  if (!isDelayVectorHost(request.headers.get('host') ?? request.nextUrl.host)) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(DV_PATH_HEADER, `${pathname}${search}`);
  const pass = () => NextResponse.next({ request: { headers: requestHeaders } });

  // Login flow, invite flow and the ops health check stay public.
  if (isDelayVectorPublicPath(pathname)) return pass();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const authed = isSessionTokenShape(token);

  // Bundled DelayVector brand assets are part of the locked site. Only the logo
  // stays public (the login page header renders it); everything else 404s for guests.
  if (pathname.startsWith('/brand/delayvector/')) {
    if (pathname === '/brand/delayvector/logo.svg' || authed) return pass();
    return new NextResponse('Not found', { status: 404 });
  }

  if (authed) return pass();

  // Static-file paths are excluded by config.matcher; pass them defensively in
  // case the matcher is ever broadened (only /brand/delayvector/* is gated above).
  if (/\.[a-z0-9]+$/i.test(pathname)) return pass();

  // APIs get a machine-readable denial; pages get sent to the login screen.
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }
  return NextResponse.redirect(new URL(buildLoginPath(pathname, search), request.url));
}

export const config = {
  matcher: [
    // Everything except Next internals and static files (public/ assets,
    // favicon) so the login page's CSS/JS and brand images never get blocked.
    '/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)',
    // Bundled DelayVector brand assets run through the auth check explicitly
    // (the rule above skips all dotted paths, including these).
    '/brand/delayvector/:path*',
  ],
};
