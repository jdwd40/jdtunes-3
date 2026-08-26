// Server-side DelayVector gate. proxy.ts is only the optimistic boundary (Next.js
// docs require authorization inside every page/route too) — these helpers are the
// authoritative checks, backed by getCurrentUser() which resolves the opaque
// cookie token through the auth_sessions table (joined to profiles), so
// signed-out, expired and disabled-account sessions are all rejected.
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { getCurrentUser, type SessionUser } from './auth';
import { getActiveSite } from './site';
import { buildLoginPath, DELAYVECTOR_SLUG, DV_PATH_HEADER, safeReturnPath } from './delayvector-auth';

/** True when the current request's Host resolves to the DelayVector site. */
export async function isDelayVectorSite(): Promise<boolean> {
  const site = await getActiveSite();
  return site.slug === DELAYVECTOR_SLUG;
}

/**
 * Page gate for DelayVector-only protection. On DelayVector, an unauthenticated
 * visitor is redirected to /login, preserving the original path (stamped by
 * proxy.ts) as a safe return URL. On Freqdom/K-LUV this is a no-op and returns
 * null, leaving their public catalogue behaviour untouched.
 */
export async function requireDelayVectorPageUser(): Promise<SessionUser | null> {
  if (!(await isDelayVectorSite())) return null;
  const user = await getCurrentUser();
  if (user) return user;
  const hdrs = await headers();
  const current = safeReturnPath(hdrs.get(DV_PATH_HEADER));
  redirect(current ? buildLoginPath(current) : '/login');
}

/**
 * API gate for DelayVector-only protection: 401 JSON for unauthenticated
 * DelayVector callers, null when the request is allowed (authenticated, or a
 * non-DelayVector site whose routes stay public).
 */
export async function denyDelayVectorGuest(): Promise<NextResponse | null> {
  if (!(await isDelayVectorSite())) return null;
  const user = await getCurrentUser();
  if (user) return null;
  return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
}
