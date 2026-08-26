import { describe, it, expect } from 'vitest';
import { generateSessionToken, isSessionTokenShape, sessionTokenDigest } from '@/lib/session-token';

describe('opaque session tokens', () => {
  it('generates 43-char base64url tokens that pass the shape check', () => {
    const token = generateSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isSessionTokenShape(token)).toBe(true);
  });

  it('never repeats a token (256-bit random)', () => {
    const seen = new Set(Array.from({ length: 1000 }, () => generateSessionToken()));
    expect(seen.size).toBe(1000);
  });

  it('digests deterministically to 64-hex, distinct per token', () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(sessionTokenDigest(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(sessionTokenDigest(a)).toBe(sessionTokenDigest(a));
    expect(sessionTokenDigest(a)).not.toBe(sessionTokenDigest(b));
    // The digest must not contain the raw token (only the digest is stored).
    expect(sessionTokenDigest(a)).not.toContain(a);
  });
});

describe('token shape hardening', () => {
  it('rejects garbage, empty and missing tokens', () => {
    expect(isSessionTokenShape('not-a-token')).toBe(false);
    expect(isSessionTokenShape('')).toBe(false);
    expect(isSessionTokenShape(null)).toBe(false);
    expect(isSessionTokenShape(undefined)).toBe(false);
  });

  it('rejects trailing/leading garbage and tampered lengths', () => {
    const t = generateSessionToken();
    expect(isSessionTokenShape(t + 'x')).toBe(false);
    expect(isSessionTokenShape(t + 'AAAA')).toBe(false);
    expect(isSessionTokenShape(t.slice(1))).toBe(false);
    expect(isSessionTokenShape('x' + t)).toBe(false);
  });

  it('rejects legacy stateless HMAC cookies (pre-migration tokens require re-login)', () => {
    // Old format: base64url("id|email|role|ts|sig") — contains no valid 43-char shape.
    const legacy = Buffer.from(
      '11111111-1111-1111-1111-111111111111|a@b.c|admin|1700000000000|' + 'a'.repeat(64),
    ).toString('base64url');
    expect(isSessionTokenShape(legacy)).toBe(false);
  });

  it('rejects tokens outside the base64url alphabet', () => {
    expect(isSessionTokenShape('%'.repeat(43))).toBe(false);
    expect(isSessionTokenShape('a'.repeat(42) + '+')).toBe(false);
    expect(isSessionTokenShape('a'.repeat(42) + '=')).toBe(false);
  });
});
