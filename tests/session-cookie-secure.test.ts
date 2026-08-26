import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';

// Regression coverage for the live-browser login failure found after the
// DelayVector auth gate landed: the session cookie's `Secure` attribute was
// derived from NODE_ENV, so a production-mode server serving plain http
// (local `next start`, any non-TLS deployment) issued a cookie browsers
// silently refuse to store — valid credentials produced no session. The
// attribute must follow the actual request scheme (x-forwarded-proto), which
// production Nginx sets to https and Next stamps from the socket otherwise.

let cookieJar: Record<string, { value: string; options: Record<string, unknown> }> = {};
let currentProto: string | null = null;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar[name] ? { name, value: cookieJar[name].value } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      cookieJar[name] = { value, options };
    },
    delete: (name: string) => {
      delete cookieJar[name];
    },
  }),
  headers: async () => {
    const h: Record<string, string> = { host: 'delayvector.com' };
    if (currentProto !== null) h['x-forwarded-proto'] = currentProto;
    return new Headers(h);
  },
}));

import { login } from '@/lib/auth';
import { SESSION_COOKIE, SESSION_MAX_AGE } from '@/lib/session-token';

const PASSWORD = 'secure-flag-test-password';

describe('session cookie Secure attribute follows the request scheme', () => {
  const email = `secure-flag-${crypto.randomUUID()}@test.local`;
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
    currentProto = null;
  });

  it('is NOT Secure over plain http, so browsers actually store the session', async () => {
    currentProto = 'http';
    expect(await login(email, PASSWORD)).not.toBeNull();
    const cookie = cookieJar[SESSION_COOKIE];
    expect(cookie).toBeTruthy();
    expect(cookie.options.secure).toBe(false);
    expect(cookie.options.httpOnly).toBe(true);
    expect(cookie.options.sameSite).toBe('lax');
    expect(cookie.options.maxAge).toBe(SESSION_MAX_AGE); // bounded expiry
    expect(cookie.options.path).toBe('/');
  });

  it('stays Secure over https (production behind TLS-terminating Nginx)', async () => {
    currentProto = 'https';
    expect(await login(email, PASSWORD)).not.toBeNull();
    const cookie = cookieJar[SESSION_COOKIE];
    expect(cookie).toBeTruthy();
    expect(cookie.options.secure).toBe(true);
    expect(cookie.options.httpOnly).toBe(true);
  });

  it('keeps the historical NODE_ENV behaviour when no proto header exists', async () => {
    // vitest runs as NODE_ENV=test (non-production) → not Secure.
    currentProto = null;
    expect(await login(email, PASSWORD)).not.toBeNull();
    expect(cookieJar[SESSION_COOKIE].options.secure).toBe(process.env.NODE_ENV === 'production');
  });
});
