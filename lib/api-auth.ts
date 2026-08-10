// Authentication for the content management API (issue #5).
//
// Two mechanisms, both resolving to the same SessionUser shape as the web app:
//   1. Browser calls reuse the existing signed httpOnly session cookie (lib/auth.ts).
//   2. Scripts/external agents send `Authorization: Bearer jdt_<hex>` — an API token
//      provisioned per admin user via scripts/api-token.ts. Only the SHA-256 digest of
//      the token is stored (api_tokens table); the raw token is shown once at creation.
//      Tokens are individually revocable and belong to a specific user; disabling the
//      profile or revoking the token immediately cuts access.
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCurrentUser, type SessionUser } from './auth';
import { query } from './db';
import { getAdminSite, getSiteBySlug } from './site';
import type { Site } from './types';

export const API_TOKEN_PREFIX = 'jdt_';

export interface ApiTokenRow {
  id: string;
  user_id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/** SHA-256 digest of a raw API token — the only form ever stored. */
export function hashApiToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function ensureApiTokenTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS api_tokens (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT '',
      token_digest TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_used_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ
    );
  `);
}

/** Create a token for a user. The raw token is returned once and never stored. */
export async function createApiToken(userId: string, label = ''): Promise<{ id: string; token: string }> {
  await ensureApiTokenTable();
  const token = API_TOKEN_PREFIX + crypto.randomBytes(32).toString('hex');
  const res = await query<{ id: string }>(
    'INSERT INTO api_tokens (user_id, label, token_digest) VALUES ($1, $2, $3) RETURNING id',
    [userId, label, hashApiToken(token)],
  );
  return { id: res.rows[0].id, token };
}

export async function listApiTokens(userId?: string): Promise<ApiTokenRow[]> {
  await ensureApiTokenTable();
  if (userId) {
    const res = await query<ApiTokenRow>(
      'SELECT id, user_id, label, created_at, last_used_at, revoked_at FROM api_tokens WHERE user_id=$1 ORDER BY created_at DESC',
      [userId],
    );
    return res.rows;
  }
  const res = await query<ApiTokenRow>(
    'SELECT id, user_id, label, created_at, last_used_at, revoked_at FROM api_tokens ORDER BY created_at DESC',
  );
  return res.rows;
}

export async function revokeApiToken(idOrLabel: string): Promise<number> {
  await ensureApiTokenTable();
  const res = await query(
    'UPDATE api_tokens SET revoked_at = NOW() WHERE revoked_at IS NULL AND (id::text = $1 OR label = $1)',
    [idOrLabel],
  );
  return res.rowCount ?? 0;
}

/** Resolve a Bearer token to a live (non-disabled) user; null when invalid/revoked/disabled. */
async function userForApiToken(token: string): Promise<SessionUser | null> {
  if (!token.startsWith(API_TOKEN_PREFIX)) return null;
  await ensureApiTokenTable();
  const res = await query<{ id: string; user_id: string; email: string; role: 'listener' | 'admin'; disabled_at: string | null }>(
    `SELECT t.id, t.user_id, p.email, p.role, p.disabled_at
     FROM api_tokens t JOIN profiles p ON p.id = t.user_id
     WHERE t.token_digest = $1 AND t.revoked_at IS NULL`,
    [hashApiToken(token)],
  );
  const row = res.rows[0];
  if (!row || row.disabled_at) return null;
  // Best-effort usage stamp; failure must never block authentication.
  query('UPDATE api_tokens SET last_used_at = NOW() WHERE id = $1', [row.id]).catch(() => {});
  return { id: row.user_id, email: row.email, role: row.role, disabled_at: row.disabled_at };
}

/**
 * Resolve the caller for a content-API request. A Bearer header always wins over the
 * session cookie (and never falls back to it when present-but-invalid, so a script with
 * a bad token cannot silently act as a browser session).
 */
export async function authenticateApiRequest(request: Request): Promise<SessionUser | null> {
  const header = request.headers.get('authorization');
  if (header) {
    const m = header.match(/^Bearer\s+(.+)$/i);
    if (!m) return null;
    return userForApiToken(m[1].trim());
  }
  return getCurrentUser();
}

export function apiError(status: number, error: string): NextResponse {
  return NextResponse.json({ ok: false, error }, { status });
}

type AuthOutcome = { user: SessionUser } | { response: NextResponse };

/** Admin gate for every content-API endpoint: 401 unauthenticated, 403 authenticated non-admin. */
export async function requireApiAdmin(request: Request): Promise<AuthOutcome> {
  const user = await authenticateApiRequest(request);
  if (!user) return { response: apiError(401, 'Authentication required.') };
  if (user.role !== 'admin') return { response: apiError(403, 'Admin only.') };
  return { user };
}

type SiteOutcome = { site: Site } | { response: NextResponse };

/**
 * Site scope for a content-API request. Defaults to the admin-selected site (the same
 * httpOnly-cookie semantics as the admin UI); a `?site=<slug>` query parameter overrides
 * it for that call so scripts can target a site without juggling cookies.
 */
export async function resolveApiSite(request: Request): Promise<SiteOutcome> {
  const slug = new URL(request.url).searchParams.get('site');
  if (slug) {
    const site = await getSiteBySlug(slug);
    if (!site) return { response: apiError(400, 'Unknown site.') };
    return { site };
  }
  return { site: await getAdminSite() };
}

/** Uniform 500 — log server-side, never leak internals (SQL, paths, secrets) to clients. */
export function internalApiError(e: unknown): NextResponse {
  console.error('content API error', e);
  return apiError(500, 'Internal server error.');
}
