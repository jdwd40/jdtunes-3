import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';

// DelayVector auth boundary — server-side integration against the real test database.
// Covers: invalid/valid login, session persistence across requests, sign-out,
// disabled accounts, and the API gates on the media/data routes. Freqdom/K-LUV
// behaviour is asserted to stay public.

let cookieJar: Record<string, string> = {};
let currentHost = 'delayvector.com';

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar[name] ? { name, value: cookieJar[name] } : undefined),
    set: (name: string, value: string) => {
      cookieJar[name] = value;
    },
    delete: (name: string) => {
      delete cookieJar[name];
    },
  }),
  headers: async () => new Headers({ host: currentHost }),
}));

import { login, logout, getCurrentUser } from '@/lib/auth';
import { SESSION_COOKIE, generateSessionToken, sessionTokenDigest } from '@/lib/session-token';
import { GET as imagesGET } from '@/app/api/images/route';
import { GET as streamGET } from '@/app/api/tracks/[id]/stream/route';
import { GET as downloadGET } from '@/app/api/tracks/[id]/download/route';
import { POST as playPOST } from '@/app/api/tracks/[id]/play/route';

const PASSWORD = 'dv-test-password-123';
const trackParams = (id: string) => ({ params: Promise.resolve({ id }) });
const trackId = crypto.randomUUID();
const trackUrl = (route: string) => `https://delayvector.com/api/tracks/${trackId}/${route}`;

describe('DelayVector server-side auth boundary (integration)', () => {
  const email = `dv-boundary-${crypto.randomUUID()}@test.local`;
  let userId: string;

  beforeAll(async () => {
    const bcrypt = await import('bcryptjs');
    const hash = await bcrypt.hash(PASSWORD, 10);
    const res = await query<{ id: string }>("INSERT INTO profiles (email, role) VALUES ($1, 'listener') RETURNING id", [email]);
    userId = res.rows[0].id;
    await query('INSERT INTO passwords (user_id, hash) VALUES ($1, $2)', [userId, hash]);
  });

  afterAll(async () => {
    await query('DELETE FROM profiles WHERE id = $1', [userId]); // passwords row cascades
    await closePool();
  });

  beforeEach(() => {
    cookieJar = {};
    currentHost = 'delayvector.com';
  });

  it('rejects invalid logins and issues no session', async () => {
    expect(await login(email, 'wrong-password')).toBeNull();
    expect(await login('nobody@test.local', PASSWORD)).toBeNull();
    expect(cookieJar[SESSION_COOKIE]).toBeUndefined();
  });

  it('valid credentials issue an authenticated session that survives later requests', async () => {
    const user = await login(email, PASSWORD);
    expect(user).toMatchObject({ id: userId, email, role: 'listener' });
    expect(cookieJar[SESSION_COOKIE]).toBeTruthy();

    // Refresh / navigation: the cookie alone (no re-login) resolves the user again.
    expect((await getCurrentUser())?.id).toBe(userId);
    expect((await getCurrentUser())?.id).toBe(userId);
  });

  it('sign out destroys the session and later requests are anonymous again', async () => {
    await login(email, PASSWORD);
    expect(await getCurrentUser()).not.toBeNull();

    await logout();
    expect(cookieJar[SESSION_COOKIE]).toBeUndefined();
    expect(await getCurrentUser()).toBeNull();

    // The media/data routes deny the now-anonymous caller on DelayVector.
    const res = await imagesGET(new Request('https://delayvector.com/api/images?path=jdtunes-images/x.jpg'));
    expect(res.status).toBe(401);
  });

  it('a copied pre-logout cookie is rejected by pages and APIs after sign out (replay)', async () => {
    await login(email, PASSWORD);
    const captured = cookieJar[SESSION_COOKIE];
    expect(captured).toBeTruthy();
    expect((await getCurrentUser())?.id).toBe(userId);

    await logout();

    // Fresh browser context: the attacker reinstalls the captured cookie.
    cookieJar = { [SESSION_COOKIE]: captured };
    expect(await getCurrentUser()).toBeNull();
    const page = await imagesGET(new Request('https://delayvector.com/api/images?path=jdtunes-images/x.jpg'));
    expect(page.status).toBe(401);
    const api = await streamGET(new Request(trackUrl('stream')), trackParams(trackId));
    expect(api.status).toBe(401);

    // The server session was revoked, not just the browser cookie removed.
    const row = await query<{ revoked: boolean }>(
      'SELECT (revoked_at IS NOT NULL) AS revoked FROM auth_sessions WHERE token_digest = $1',
      [sessionTokenDigest(captured)],
    );
    expect(row.rows[0]?.revoked).toBe(true);

    // A fresh login must mint a NEW token, never resurrect the captured one.
    await login(email, PASSWORD);
    expect(cookieJar[SESSION_COOKIE]).toBeTruthy();
    expect(cookieJar[SESSION_COOKIE]).not.toBe(captured);
    expect((await getCurrentUser())?.id).toBe(userId);
  });

  it('rejects unknown, expired and malformed sessions', async () => {
    // Unknown: well-shaped but never issued.
    cookieJar[SESSION_COOKIE] = generateSessionToken();
    expect(await getCurrentUser()).toBeNull();

    // Expired: a real session whose expiry has passed.
    await login(email, PASSWORD);
    const live = cookieJar[SESSION_COOKIE];
    await query("UPDATE auth_sessions SET expires_at = NOW() - INTERVAL '1 hour' WHERE token_digest = $1", [
      sessionTokenDigest(live),
    ]);
    expect(await getCurrentUser()).toBeNull();

    // Malformed cookie values never reach the DB at all.
    cookieJar[SESSION_COOKIE] = 'not-a-real-token';
    expect(await getCurrentUser()).toBeNull();
  });

  it('a failed login creates no server session and no cookie', async () => {
    const before = await query<{ n: string }>('SELECT COUNT(*)::text AS n FROM auth_sessions WHERE user_id = $1', [userId]);
    expect(await login(email, 'definitely-wrong')).toBeNull();
    expect(cookieJar[SESSION_COOKIE]).toBeUndefined();
    const after = await query<{ n: string }>('SELECT COUNT(*)::text AS n FROM auth_sessions WHERE user_id = $1', [userId]);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it('a disabled account loses access even with a live, unexpired session', async () => {
    // Real server-side session resolves fine while the account is enabled...
    await login(email, PASSWORD);
    expect((await getCurrentUser())?.id).toBe(userId);

    await query('UPDATE profiles SET disabled_at = NOW() WHERE id = $1', [userId]);
    try {
      expect(await getCurrentUser()).toBeNull();
      expect(await login(email, PASSWORD)).toBeNull();
      const res = await streamGET(new Request(trackUrl('stream')), trackParams(trackId));
      expect(res.status).toBe(401);
    } finally {
      await query('UPDATE profiles SET disabled_at = NULL WHERE id = $1', [userId]);
    }
  });

  it('denies every protected media/data API to DelayVector guests', async () => {
    const checks = [
      await imagesGET(new Request('https://delayvector.com/api/images?path=jdtunes-images/x.jpg')),
      await streamGET(new Request(trackUrl('stream')), trackParams(trackId)),
      await downloadGET(new Request(trackUrl('download')), trackParams(trackId)),
      await playPOST(new Request(trackUrl('play'), { method: 'POST' }), trackParams(trackId)),
    ];
    for (const res of checks) expect(res.status).toBe(401);
  });

  it('serves the same routes to an authenticated DelayVector user', async () => {
    await login(email, PASSWORD);
    // Track does not exist → 404, which proves the request passed the auth gate.
    const res = await streamGET(new Request(trackUrl('stream')), trackParams(trackId));
    expect(res.status).toBe(404);
    const img = await imagesGET(new Request('https://delayvector.com/api/images?path=jdtunes-images/x.jpg'));
    expect(img.status).toBe(404);
  });

  it('keeps Freqdom and K-LUV public for the same routes', async () => {
    for (const host of ['freqdom.com', 'www.k-luv.com']) {
      currentHost = host;
      // No session at all: guests still reach the handler (404 unknown track, not 401).
      const res = await streamGET(new Request(`https://${host}/api/tracks/${trackId}/stream`), trackParams(trackId));
      expect(res.status).toBe(404);
      const img = await imagesGET(new Request(`https://${host}/api/images?path=jdtunes-images/x.jpg`));
      expect(img.status).toBe(404);
    }
  });
});
