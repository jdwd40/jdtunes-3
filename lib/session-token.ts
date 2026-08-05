// Pure HMAC session token helpers — no next/headers, safe for vitest.
import crypto from 'crypto';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function sessionSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'local-dev-secret'
  );
}

export function createSessionToken(
  user: { id: string; email: string; role: string },
  now = Date.now(),
): string {
  const ts = now.toString();
  const payload = `${user.id}|${user.email}|${user.role}|${ts}`;
  const sig = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('hex');
  return Buffer.from(`${payload}|${sig}`).toString('base64url');
}

export function parseSessionToken(
  token: string,
  now = Date.now(),
): { id: string; email: string; role: string } | null {
  try {
    const raw = Buffer.from(token, 'base64url').toString('utf8');
    const parts = raw.split('|');
    if (parts.length !== 5) return null;
    const [id, email, role, ts, sig] = parts;
    if (!id || !email || !role || !ts || !sig) return null;
    const payload = `${id}|${email}|${role}|${ts}`;
    const expected = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(sig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const age = now - parseInt(ts, 10);
    if (Number.isNaN(age) || age > SESSION_MAX_AGE_SECONDS * 1000 || age < 0) return null;
    return { id, email, role };
  } catch {
    return null;
  }
}

export const SESSION_COOKIE = 'jdtunes_session';
export const SESSION_MAX_AGE = SESSION_MAX_AGE_SECONDS;
