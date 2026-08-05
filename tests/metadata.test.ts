import { describe, it, expect } from 'vitest';
import { sanitizeFilename } from '@/lib/metadata';

describe('sanitizeFilename', () => {
  it('removes unsafe characters', () => {
    expect(sanitizeFilename('AC/DC: "Live" <1979>?')).toBe('ACDC Live 1979');
  });
  it('collapses whitespace', () => {
    expect(sanitizeFilename('a   b\tc')).toBe('a b c');
  });
  it('caps length at 100', () => {
    expect(sanitizeFilename('x'.repeat(300)).length).toBe(100);
  });
  it('produces a valid artist-title name', () => {
    expect(sanitizeFilename('JD - Neon Rain')).toBe('JD - Neon Rain');
  });
});
