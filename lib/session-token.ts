// Opaque session token helpers — no next/headers, safe for vitest.
//
// The jdtunes_session cookie carries a random 256-bit token with zero embedded
// state. The server stores only its SHA-256 digest in auth_sessions, so logout
// can revoke the row and a copied pre-logout cookie is worthless afterwards.
// There is deliberately no stateless parse/verify path: authentication always
// resolves through the database (see lib/auth.ts getCurrentUser).
import crypto from 'crypto';

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

// 32 random bytes, base64url-encoded → exactly 43 chars from this alphabet.
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/** Fresh opaque session token for the cookie. Cryptographically random. */
export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Cheap shape check for the optimistic proxy layer. Says nothing about
 * validity — a well-formed but unknown/revoked/expired token still has to be
 * rejected by the DB-backed server guards. Anything not matching the shape is
 * definitely not a session (garbage, tampered, or a legacy HMAC cookie).
 */
export function isSessionTokenShape(token: string | null | undefined): boolean {
  return !!token && TOKEN_SHAPE.test(token);
}

/** SHA-256 digest of a session token — the only form stored in auth_sessions. */
export function sessionTokenDigest(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export const SESSION_COOKIE = 'jdtunes_session';
export const SESSION_MAX_AGE = SESSION_MAX_AGE_SECONDS;
