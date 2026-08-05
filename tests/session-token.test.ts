import { describe, it, expect } from 'vitest';
import { createSessionToken, parseSessionToken } from '@/lib/session-token';

const user = { id: '11111111-1111-1111-1111-111111111111', email: 'a@b.c', role: 'admin' };

describe('session tokens', () => {
  it('round-trips a valid token', () => {
    const token = createSessionToken(user);
    expect(parseSessionToken(token)).toEqual(user);
  });
  it('rejects a tampered token', () => {
    const token = createSessionToken(user);
    const tampered = token.slice(0, -4) + (token.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(parseSessionToken(tampered)).toBeNull();
  });
  it('rejects an expired token', () => {
    const past = Date.now() - 31 * 24 * 60 * 60 * 1000;
    const token = createSessionToken(user, past);
    expect(parseSessionToken(token)).toBeNull();
  });
  it('rejects a future token', () => {
    const future = Date.now() + 60_000;
    const token = createSessionToken(user, future);
    expect(parseSessionToken(token)).toBeNull();
  });
  it('rejects garbage', () => {
    expect(parseSessionToken('not-a-token')).toBeNull();
    expect(parseSessionToken('')).toBeNull();
  });
});
