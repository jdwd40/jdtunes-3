import { describe, it, expect } from 'vitest';
import { resolveSiteSlugFromHost } from '@/lib/site-host';

const SITES = [
  { domain: 'freqdom.com', slug: 'freqdom' },
  { domain: 'k-luv.com', slug: 'kluv' },
  { domain: 'delayvector.com', slug: 'delayvector' },
];

describe('resolveSiteSlugFromHost', () => {
  it('matches a bare domain', () => {
    expect(resolveSiteSlugFromHost('freqdom.com', SITES, 'freqdom')).toBe('freqdom');
  });

  it('strips a leading www. and port, and is case-insensitive', () => {
    expect(resolveSiteSlugFromHost('www.K-LUV.com:443', SITES, 'freqdom')).toBe('kluv');
  });

  it('matches without www with a port', () => {
    expect(resolveSiteSlugFromHost('delayvector.com:3000', SITES, 'freqdom')).toBe('delayvector');
  });

  it('falls back to the default slug for an unknown host', () => {
    expect(resolveSiteSlugFromHost('unknown-domain.example', SITES, 'freqdom')).toBe('freqdom');
  });

  it('falls back to the default slug when host is missing', () => {
    expect(resolveSiteSlugFromHost(null, SITES, 'freqdom')).toBe('freqdom');
    expect(resolveSiteSlugFromHost(undefined, SITES, 'freqdom')).toBe('freqdom');
    expect(resolveSiteSlugFromHost('', SITES, 'freqdom')).toBe('freqdom');
  });
});
