import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';

// Issue #5: bearer API tokens for the content API. Real test database; the cookie
// fallback path is exercised with an empty cookie store (no session → null).

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

import {
  hashApiToken,
  createApiToken,
  listApiTokens,
  revokeApiToken,
  authenticateApiRequest,
  requireApiAdmin,
  API_TOKEN_PREFIX,
} from '@/lib/api-auth';

const bearer = (token: string) =>
  new Request('http://localhost/api/admin/content/albums', { headers: { authorization: `Bearer ${token}` } });

describe('content API bearer auth (issue #5)', () => {
  const adminEmail = `api-admin-${crypto.randomUUID()}@test.local`;
  const listenerEmail = `api-listener-${crypto.randomUUID()}@test.local`;
  let adminId: string;
  let listenerId: string;

  beforeAll(async () => {
    const a = await query<{ id: string }>("INSERT INTO profiles (email, role) VALUES ($1, 'admin') RETURNING id", [adminEmail]);
    adminId = a.rows[0].id;
    const l = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [listenerEmail, 'listener']);
    listenerId = l.rows[0].id;
  });

  afterAll(async () => {
    await query('DELETE FROM api_tokens WHERE user_id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await query('DELETE FROM profiles WHERE id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await closePool();
  });

  it('stores only the SHA-256 digest, never the raw token', async () => {
    const { id, token } = await createApiToken(adminId, 'digest-check');
    expect(token.startsWith(API_TOKEN_PREFIX)).toBe(true);
    const res = await query<{ token_digest: string }>('SELECT token_digest FROM api_tokens WHERE id=$1', [id]);
    expect(res.rows[0].token_digest).toBe(hashApiToken(token));
    expect(res.rows[0].token_digest).not.toBe(token);
    expect(res.rows[0].token_digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('authenticates a valid bearer token to its owning user and stamps last_used_at', async () => {
    const { id, token } = await createApiToken(adminId, 'valid');
    const user = await authenticateApiRequest(bearer(token));
    expect(user).toMatchObject({ id: adminId, email: adminEmail, role: 'admin' });
    const res = await query<{ last_used_at: string | null }>('SELECT last_used_at FROM api_tokens WHERE id=$1', [id]);
    expect(res.rows[0].last_used_at).not.toBeNull();
  });

  it('rejects unknown, malformed and wrong-prefix tokens', async () => {
    expect(await authenticateApiRequest(bearer(`${API_TOKEN_PREFIX}${'0'.repeat(64)}`))).toBeNull();
    expect(await authenticateApiRequest(bearer('not-a-token'))).toBeNull();
    expect(await authenticateApiRequest(new Request('http://localhost/x', { headers: { authorization: 'Basic abc' } }))).toBeNull();
  });

  it('revoked tokens stop working immediately', async () => {
    const { id, token } = await createApiToken(adminId, 'revoke-me');
    expect(await authenticateApiRequest(bearer(token))).not.toBeNull();
    expect(await revokeApiToken(id)).toBe(1);
    expect(await authenticateApiRequest(bearer(token))).toBeNull();
  });

  it('tokens of a disabled profile stop working', async () => {
    const { token } = await createApiToken(adminId, 'disabled-user');
    expect(await authenticateApiRequest(bearer(token))).not.toBeNull();
    await query('UPDATE profiles SET disabled_at = NOW() WHERE id=$1', [adminId]);
    try {
      expect(await authenticateApiRequest(bearer(token))).toBeNull();
    } finally {
      await query('UPDATE profiles SET disabled_at = NULL WHERE id=$1', [adminId]);
    }
  });

  it('requireApiAdmin: 401 without credentials, 403 for a listener token, user for admin', async () => {
    const noAuth = await requireApiAdmin(new Request('http://localhost/x'));
    expect('response' in noAuth && noAuth.response.status).toBe(401);
    if ('response' in noAuth) expect(await noAuth.response.json()).toEqual({ ok: false, error: 'Authentication required.' });

    const { token: listenerToken } = await createApiToken(listenerId, 'listener');
    const forbidden = await requireApiAdmin(bearer(listenerToken));
    expect('response' in forbidden && forbidden.response.status).toBe(403);
    if ('response' in forbidden) expect(await forbidden.response.json()).toEqual({ ok: false, error: 'Admin only.' });

    const { token: adminToken } = await createApiToken(adminId, 'admin-gate');
    const ok = await requireApiAdmin(bearer(adminToken));
    expect('user' in ok && ok.user.role).toBe('admin');
  });

  it('a bearer header never falls back to cookie auth', async () => {
    // No session cookie exists in this test environment; an invalid bearer must yield
    // 401 (not a silent downgrade to any ambient session).
    const res = await requireApiAdmin(bearer(`${API_TOKEN_PREFIX}${'f'.repeat(64)}`));
    expect('response' in res && res.response.status).toBe(401);
  });

  it('listApiTokens shows metadata without digests', async () => {
    const { id } = await createApiToken(adminId, 'listed');
    const tokens = await listApiTokens(adminId);
    const row = tokens.find((t) => t.id === id);
    expect(row).toBeDefined();
    expect(row?.label).toBe('listed');
    expect(row && !('token_digest' in row)).toBe(true);
  });
});
