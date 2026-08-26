import { cookies, headers } from 'next/headers';
import * as bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { query, withTransaction } from './db';
import { generateSessionToken, isSessionTokenShape, sessionTokenDigest, SESSION_COOKIE, SESSION_MAX_AGE } from './session-token';
import type { Profile } from './types';

export interface SessionUser {
  id: string;
  email: string;
  role: 'listener' | 'admin';
  disabled_at?: string | null;
}

/**
 * Resolve the caller from the session cookie through the server-side
 * auth_sessions table. Stateless parsing is deliberately impossible: unknown,
 * revoked (signed-out) and expired sessions all fail here, as do disabled
 * accounts, so a copied pre-logout cookie can never authenticate.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!isSessionTokenShape(token)) return null;

  const res = await query<Profile>(
    `SELECT p.id, p.email, p.role, p.disabled_at
     FROM auth_sessions s
     JOIN profiles p ON p.id = s.user_id
     WHERE s.token_digest = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()`,
    [sessionTokenDigest(token as string)],
  );
  const profile = res.rows[0];
  if (!profile || profile.disabled_at) return null;
  return {
    id: profile.id,
    email: profile.email,
    role: profile.role as 'listener' | 'admin',
    disabled_at: profile.disabled_at,
  };
}

export async function requireUser(allowedRoles: ('listener' | 'admin')[] = ['listener', 'admin']): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHORIZED');
  if (!allowedRoles.includes(user.role)) throw new Error('FORBIDDEN');
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  return requireUser(['admin']);
}

async function issueSessionCookie(user: { id: string; email: string; role: string }) {
  const token = generateSessionToken();
  // Server-side session first: the cookie must never reference a session the
  // server cannot resolve and revoke. Only the digest is stored, never the
  // raw token. Fail closed — if the row cannot be created, no cookie is set.
  await query(
    'INSERT INTO auth_sessions (user_id, token_digest, expires_at) VALUES ($1, $2, NOW() + make_interval(secs => $3))',
    [user.id, sessionTokenDigest(token), SESSION_MAX_AGE],
  );
  const cookieStore = await cookies();
  // `Secure` follows the actual request scheme, not the build mode. Production
  // terminates TLS at Nginx, which passes X-Forwarded-Proto: https, so the
  // cookie stays Secure there. A production-mode local server (`next start`
  // over plain http) positively reports proto http and must not mark the
  // cookie Secure: browsers silently drop Secure cookies from non-secure
  // origins, which made a real valid login issue a session the browser could
  // never store. Next itself stamps x-forwarded-proto from the socket when no
  // upstream proxy set it, so the header is effectively always present in a
  // live request; the NODE_ENV fallback only covers non-request contexts.
  const proto = (await headers()).get('x-forwarded-proto');
  const secure = proto ? proto.includes('https') : process.env.NODE_ENV === 'production';
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
}

export async function login(email: string, password: string): Promise<SessionUser | null> {
  const res = await query<{ id: string; email: string; role: 'listener' | 'admin'; disabled_at: string | null; hash: string | null }>(
    'SELECT p.id, p.email, p.role, p.disabled_at, pw.hash FROM profiles p LEFT JOIN passwords pw ON pw.user_id = p.id WHERE p.email = $1',
    [email.toLowerCase()],
  );
  const row = res.rows[0];
  if (!row || row.disabled_at || !row.hash) return null;
  const ok = await bcrypt.compare(password, row.hash);
  if (!ok) return null;
  // A failed login above can never reach this point, so it can never create a
  // session. Hygiene: drop expired rows (best effort — never blocks a login).
  query('DELETE FROM auth_sessions WHERE expires_at < NOW()').catch(() => undefined);
  await issueSessionCookie({ id: row.id, email: row.email, role: row.role });
  return { id: row.id, email: row.email, role: row.role, disabled_at: row.disabled_at };
}

export async function logout() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  // Revoke the server-side session BEFORE clearing the cookie, so a copied
  // pre-logout cookie is dead even if the cookie deletion never reaches the
  // browser. A second logout or an already-revoked token is a harmless no-op.
  if (isSessionTokenShape(token)) {
    await query('UPDATE auth_sessions SET revoked_at = NOW() WHERE token_digest = $1 AND revoked_at IS NULL', [
      sessionTokenDigest(token as string),
    ]);
  }
  cookieStore.delete(SESSION_COOKIE);
}

export async function createProfile(email: string, role: 'listener' | 'admin' = 'listener'): Promise<Profile> {
  const res = await query<Profile>(
    'INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING *',
    [email.toLowerCase(), role],
  );
  return res.rows[0];
}

export async function setPassword(userId: string, plain: string) {
  const hash = await bcrypt.hash(plain, 10);
  await query(
    'INSERT INTO passwords (user_id, hash) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET hash = EXCLUDED.hash',
    [userId, hash],
  );
}

export async function ensurePasswordTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS passwords (
      user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      hash TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

export async function createInvitation(email: string, adminId: string, daysValid = 7): Promise<{ id: string; token: string }> {
  const token = crypto.randomBytes(32).toString('hex');
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const expires = new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000);
  const res = await query<{ id: string }>(
    'INSERT INTO invitations (email, token_digest, expires_at, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
    [email.toLowerCase(), digest, expires.toISOString(), adminId],
  );
  return { id: res.rows[0].id, token }; // raw token returned once for manual sharing
}

export async function acceptInvitation(email: string, token: string, password: string): Promise<Profile | null> {
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const profile = await withTransaction(async (client) => {
    const invRes = await client.query<{ id: string }>(
      'SELECT id FROM invitations WHERE email=$1 AND token_digest=$2 AND used_at IS NULL AND expires_at > NOW() FOR UPDATE',
      [email.toLowerCase(), digest],
    );
    if (!invRes.rows[0]) return null;

    let profRes = await client.query<Profile>('SELECT * FROM profiles WHERE email=$1', [email.toLowerCase()]);
    let prof = profRes.rows[0];
    if (!prof) {
      profRes = await client.query<Profile>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING *', [email.toLowerCase(), 'listener']);
      prof = profRes.rows[0];
    }
    if (!prof) return null;
    await client.query('UPDATE invitations SET used_at=NOW() WHERE id=$1', [invRes.rows[0].id]);
    const hash = await bcrypt.hash(password, 10);
    await client.query(
      'INSERT INTO passwords (user_id, hash) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET hash=EXCLUDED.hash',
      [prof.id, hash],
    );
    return prof;
  });
  if (profile) {
    await issueSessionCookie({ id: profile.id, email: profile.email, role: profile.role });
  }
  return profile;
}

export async function disableUser(userId: string): Promise<void> {
  await query("UPDATE profiles SET disabled_at = NOW(), updated_at=NOW() WHERE id=$1 AND role != 'admin'", [userId]);
  // Cut off live sessions immediately (getCurrentUser also rejects disabled
  // accounts via the profiles join — this is the explicit revocation layer).
  await query('UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
}

export async function enableUser(userId: string): Promise<void> {
  await query('UPDATE profiles SET disabled_at = NULL, updated_at=NOW() WHERE id=$1', [userId]);
}

export async function deleteOwnAccount(userId: string): Promise<void> {
  await withTransaction(async (client) => {
    await client.query('DELETE FROM favourites WHERE user_id = $1', [userId]);
    await client.query("UPDATE comments SET user_id = NULL, body = '[deleted by user]' WHERE user_id = $1", [userId]);
    await client.query('DELETE FROM comment_reports WHERE reporter_id = $1', [userId]);
    await client.query('DELETE FROM profiles WHERE id = $1', [userId]);
    // passwords row cascades
  });
}
