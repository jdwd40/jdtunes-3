import { describe, it, expect } from 'vitest';
import { slugify, uniqueSlug } from '@/lib/slug';

describe('slugify', () => {
  it('lowercases and hyphenates', () => {
    expect(slugify('Midnight Drive!')).toBe('midnight-drive');
  });
  it('strips diacritics and non-ascii', () => {
    expect(slugify('Café del Már')).toBe('cafe-del-mar');
  });
  it('collapses separators and trims', () => {
    expect(slugify('  --Hello__World--  ')).toBe('hello-world');
  });
  it('falls back for empty input', () => {
    expect(slugify('!!!')).toBe('item');
  });
  it('caps length', () => {
    expect(slugify('a'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe('uniqueSlug', () => {
  it('returns base when free', () => {
    expect(uniqueSlug('track', [])).toBe('track');
  });
  it('suffixes when taken', () => {
    expect(uniqueSlug('track', ['track', 'track-2'])).toBe('track-3');
  });
});
