import { describe, it, expect } from 'vitest';
import { safeObjectPath, getSignedAudioUrl, validateAudioToken } from '@/lib/storage';
import { rateLimit, timeBucket } from '@/lib/rate-limit';

describe('safeObjectPath', () => {
  it('accepts bucket-prefixed paths', () => {
    expect(safeObjectPath('jdtunes-audio/abc.mp3')).toBe('jdtunes-audio/abc.mp3');
  });
  it('rejects traversal', () => {
    expect(safeObjectPath('jdtunes-audio/../secret')).toBeNull();
    expect(safeObjectPath('../../etc/passwd')).toBeNull();
    expect(safeObjectPath('/etc/passwd')).toBeNull();
  });
  it('rejects unknown buckets', () => {
    expect(safeObjectPath('other-bucket/x.mp3')).toBeNull();
  });
});

describe('signed audio tokens', () => {
  it('round-trips a signed URL token', () => {
    const url = getSignedAudioUrl('jdtunes-audio/x.mp3', 60);
    const token = new URL(url, 'http://localhost').searchParams.get('token')!;
    expect(validateAudioToken(token)).toEqual({ path: 'jdtunes-audio/x.mp3' });
  });
  it('rejects tampered tokens', () => {
    const url = getSignedAudioUrl('jdtunes-audio/x.mp3', 60);
    const token = new URL(url, 'http://localhost').searchParams.get('token')!;
    expect(validateAudioToken(token.slice(0, -2) + 'xx')).toBeNull();
  });
  it('rejects expired tokens', () => {
    const url = getSignedAudioUrl('jdtunes-audio/x.mp3', -10);
    const token = new URL(url, 'http://localhost').searchParams.get('token')!;
    expect(validateAudioToken(token)).toBeNull();
  });
});

describe('rateLimit', () => {
  it('allows up to the limit then blocks', () => {
    const key = `test:${Math.random()}`;
    expect(rateLimit(key, 2, 60_000)).toBe(true);
    expect(rateLimit(key, 2, 60_000)).toBe(true);
    expect(rateLimit(key, 2, 60_000)).toBe(false);
  });
  it('different keys are independent', () => {
    expect(rateLimit(`a:${Math.random()}`, 1, 60_000)).toBe(true);
    expect(rateLimit(`b:${Math.random()}`, 1, 60_000)).toBe(true);
  });
});

describe('timeBucket', () => {
  it('buckets timestamps', () => {
    expect(timeBucket(0, 60_000)).toBe(0);
    expect(timeBucket(59_999, 60_000)).toBe(0);
    expect(timeBucket(60_000, 60_000)).toBe(1);
  });
});
