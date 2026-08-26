import { describe, it, expect } from 'vitest';
import {
  buildLoginPath,
  delayVectorHosts,
  isDelayVectorHost,
  isDelayVectorPublicPath,
  normalizeHostname,
  safeReturnPath,
} from '@/lib/delayvector-auth';

// DelayVector auth boundary — pure helpers (hostname scope, public paths, open-redirect safety).

describe('normalizeHostname', () => {
  it('lowercases, strips port and a leading www.', () => {
    expect(normalizeHostname('WWW.DelayVector.COM:443')).toBe('delayvector.com');
    expect(normalizeHostname('delayvector.com:4201')).toBe('delayvector.com');
  });

  it('handles missing hosts', () => {
    expect(normalizeHostname(null)).toBe('');
    expect(normalizeHostname(undefined)).toBe('');
    expect(normalizeHostname('')).toBe('');
  });
});

describe('isDelayVectorHost', () => {
  it('matches delayvector.com with or without www, port or case games', () => {
    expect(isDelayVectorHost('delayvector.com')).toBe(true);
    expect(isDelayVectorHost('www.delayvector.com')).toBe(true);
    expect(isDelayVectorHost('DELAYVECTOR.com:443')).toBe(true);
  });

  it('does not match Freqdom, K-LUV, unknown or lookalike hosts', () => {
    expect(isDelayVectorHost('freqdom.com')).toBe(false);
    expect(isDelayVectorHost('www.k-luv.com')).toBe(false);
    expect(isDelayVectorHost('notdelayvector.com')).toBe(false);
    expect(isDelayVectorHost('delayvector.com.evil.example')).toBe(false);
    expect(isDelayVectorHost(null)).toBe(false);
    expect(isDelayVectorHost('')).toBe(false);
  });

  it('honours the DELAYVECTOR_HOSTS override for staging/preview hosts', () => {
    const env = { DELAYVECTOR_HOSTS: 'dv-staging.example.com, dv-preview.internal' };
    expect(isDelayVectorHost('dv-staging.example.com', env)).toBe(true);
    expect(isDelayVectorHost('www.dv-preview.internal', env)).toBe(true);
    expect(isDelayVectorHost('delayvector.com', env)).toBe(false);
  });

  it('falls back to the default domain when the override is empty', () => {
    expect(delayVectorHosts({ DELAYVECTOR_HOSTS: ' , ' })).toEqual(['delayvector.com']);
  });
});

describe('isDelayVectorPublicPath', () => {
  it('allows only the login flow, invite flow and health check', () => {
    expect(isDelayVectorPublicPath('/login')).toBe(true);
    expect(isDelayVectorPublicPath('/accept-invite')).toBe(true);
    expect(isDelayVectorPublicPath('/health')).toBe(true);
    expect(isDelayVectorPublicPath('/health/')).toBe(true);
  });

  it('denies catalogue pages, nested pages and APIs', () => {
    expect(isDelayVectorPublicPath('/')).toBe(false);
    expect(isDelayVectorPublicPath('/listen')).toBe(false);
    expect(isDelayVectorPublicPath('/search')).toBe(false);
    expect(isDelayVectorPublicPath('/track/9c2e4b9a-0000-4000-8000-000000000000')).toBe(false);
    expect(isDelayVectorPublicPath('/album/some-album')).toBe(false);
    expect(isDelayVectorPublicPath('/api/images')).toBe(false);
    expect(isDelayVectorPublicPath('/api/tracks/x/stream')).toBe(false);
    expect(isDelayVectorPublicPath('/loginx')).toBe(false);
    expect(isDelayVectorPublicPath('/healthcheck')).toBe(false);
  });
});

describe('safeReturnPath', () => {
  it('accepts same-site absolute paths, including query strings', () => {
    expect(safeReturnPath('/')).toBe('/');
    expect(safeReturnPath('/listen')).toBe('/listen');
    expect(safeReturnPath('/search?q=delay+vector')).toBe('/search?q=delay+vector');
    expect(safeReturnPath('/track/abc?autoplay=1&x=%20')).toBe('/track/abc?autoplay=1&x=%20');
  });

  it('rejects open-redirect attempts', () => {
    expect(safeReturnPath('//evil.com')).toBeNull();
    expect(safeReturnPath('//evil.com/path')).toBeNull();
    expect(safeReturnPath('/\\evil.com')).toBeNull();
    expect(safeReturnPath('https://evil.com')).toBeNull();
    expect(safeReturnPath('javascript:alert(1)')).toBeNull();
    expect(safeReturnPath('/path/<script>')).toBeNull();
    expect(safeReturnPath('/path with\x00null')).toBeNull();
    expect(safeReturnPath('/line\nbreak')).toBeNull();
  });

  it('rejects empty and relative input', () => {
    expect(safeReturnPath('')).toBeNull();
    expect(safeReturnPath(null)).toBeNull();
    expect(safeReturnPath(undefined)).toBeNull();
    expect(safeReturnPath('listen')).toBeNull();
  });
});

describe('buildLoginPath', () => {
  it('is plain /login for the homepage', () => {
    expect(buildLoginPath('/', '')).toBe('/login');
  });

  it('preserves nested paths and query strings as an encoded next param', () => {
    expect(buildLoginPath('/listen', '')).toBe(`/login?next=${encodeURIComponent('/listen')}`);
    expect(buildLoginPath('/search', '?q=dv')).toBe(`/login?next=${encodeURIComponent('/search?q=dv')}`);
  });

  it('never smuggles an unsafe path into next', () => {
    // A path containing a backslash or quote fails safeReturnPath and collapses to /login.
    expect(buildLoginPath('/\\evil.com', '')).toBe('/login');
    expect(buildLoginPath('/x"<script>', '')).toBe('/login');
  });
});
