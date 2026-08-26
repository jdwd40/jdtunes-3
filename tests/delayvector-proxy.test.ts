import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { generateSessionToken, SESSION_COOKIE } from '@/lib/session-token';

// DelayVector auth boundary — the optimistic proxy layer (root proxy.ts).
// Pass-through is detected via NextResponse.next()'s x-middleware-next header.

function req(url: string, cookie?: string): NextRequest {
  const headers = new Headers();
  if (cookie) headers.set('cookie', `${SESSION_COOKIE}=${cookie}`);
  return new NextRequest(url, { headers });
}

const passesThrough = (res: Response) => res.headers.get('x-middleware-next') === '1';

describe('proxy: DelayVector host, logged out', () => {
  it('redirects / to /login', () => {
    const res = proxy(req('https://delayvector.com/'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://delayvector.com/login');
  });

  it('redirects nested protected pages to /login preserving a safe return path', () => {
    const res = proxy(req('https://www.delayvector.com/listen'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(`https://www.delayvector.com/login?next=${encodeURIComponent('/listen')}`);

    const deep = proxy(req('https://delayvector.com/search?q=dv&page=2'));
    expect(deep.headers.get('location')).toBe(
      `https://delayvector.com/login?next=${encodeURIComponent('/search?q=dv&page=2')}`,
    );
  });

  it('rejects unauthenticated API calls with 401 JSON instead of a redirect', async () => {
    for (const path of ['/api/images?path=jdtunes-images/x.jpg', '/api/tracks/abc/stream', '/api/tracks/abc/download']) {
      const res = proxy(req(`https://delayvector.com${path}`));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ ok: false, error: 'Authentication required.' });
    }
  });

  it('leaves the login flow, invite flow and health check reachable', () => {
    expect(passesThrough(proxy(req('https://delayvector.com/login')))).toBe(true);
    expect(passesThrough(proxy(req('https://delayvector.com/login?next=%2Flisten')))).toBe(true);
    expect(passesThrough(proxy(req('https://delayvector.com/accept-invite')))).toBe(true);
    expect(passesThrough(proxy(req('https://delayvector.com/health')))).toBe(true);
  });

  it('redirects on malformed session cookies', () => {
    expect(proxy(req('https://delayvector.com/listen', 'garbage')).status).toBe(307);
    expect(proxy(req('https://delayvector.com/listen', '%%%not-base64%%%')).status).toBe(307);
    // Well-formed tokens that were cut short or extended are not sessions.
    const t = generateSessionToken();
    expect(proxy(req('https://delayvector.com/listen', t.slice(0, -2))).status).toBe(307);
    expect(proxy(req('https://delayvector.com/listen', t + 'zz')).status).toBe(307);
  });

  it('passes well-shaped tokens through optimistically (unknown/revoked ones are rejected by the server guards)', () => {
    // The proxy has no DB access; opaque tokens can only be shape-checked here.
    // Authoritative rejection of unknown, expired and signed-out sessions is
    // covered server-side in tests/delayvector-boundary.test.ts.
    const unknownButWellShaped = generateSessionToken();
    expect(passesThrough(proxy(req('https://delayvector.com/listen', unknownButWellShaped)))).toBe(true);
  });

  it('locks bundled DelayVector brand assets except the login-page logo', () => {
    // Logo must stay public so the login page renders branded.
    expect(passesThrough(proxy(req('https://delayvector.com/brand/delayvector/logo.svg')))).toBe(true);
    // Landing-page imagery is part of the locked site.
    expect(proxy(req('https://delayvector.com/brand/delayvector/hero-dj.webp')).status).toBe(404);
    expect(proxy(req('https://delayvector.com/brand/delayvector/member-sasha.webp')).status).toBe(404);
    expect(proxy(req('https://delayvector.com/brand/delayvector/source/raw.png')).status).toBe(404);
    // Other sites' static assets are untouched by the boundary.
    expect(passesThrough(proxy(req('https://delayvector.com/brand/logo-32.png')))).toBe(true);
  });
});

describe('proxy: DelayVector host, valid session', () => {
  it('lets authenticated requests through to pages, APIs and brand assets', () => {
    const token = generateSessionToken();
    expect(passesThrough(proxy(req('https://delayvector.com/', token)))).toBe(true);
    expect(passesThrough(proxy(req('https://delayvector.com/listen', token)))).toBe(true);
    expect(passesThrough(proxy(req('https://delayvector.com/api/images?path=jdtunes-images/x.jpg', token)))).toBe(true);
    expect(passesThrough(proxy(req('https://delayvector.com/brand/delayvector/hero-dj.webp', token)))).toBe(true);
  });
});

describe('proxy: Freqdom and K-LUV stay public', () => {
  it('never gates freqdom.com or k-luv.com', () => {
    expect(passesThrough(proxy(req('https://freqdom.com/')))).toBe(true);
    expect(passesThrough(proxy(req('https://freqdom.com/search?q=x')))).toBe(true);
    expect(passesThrough(proxy(req('https://www.k-luv.com/listen')))).toBe(true);
    expect(passesThrough(proxy(req('https://k-luv.com/api/images?path=jdtunes-images/x.jpg')))).toBe(true);
  });

  it('does not gate unknown/other hosts (site resolution falls back server-side)', () => {
    expect(passesThrough(proxy(req('http://localhost:4201/')))).toBe(true);
  });
});
