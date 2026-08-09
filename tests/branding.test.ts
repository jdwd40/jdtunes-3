import { describe, expect, it } from 'vitest';
import { localBrandLogo } from '@/lib/branding';

describe('localBrandLogo', () => {
  it('returns the bundled mark for delayvector', () => {
    expect(localBrandLogo('delayvector')).toBe('/brand/delayvector/logo.svg');
  });

  it('returns null for sites without a bundled mark (shared fallback applies)', () => {
    expect(localBrandLogo('freqdom')).toBeNull();
    expect(localBrandLogo('kluv')).toBeNull();
    expect(localBrandLogo('unknown')).toBeNull();
  });
});
