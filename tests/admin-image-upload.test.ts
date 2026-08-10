import { describe, it, expect, vi } from 'vitest';
import crypto from 'crypto';

// Issue #4: artwork replacement reuses the existing admin image upload route — these
// tests pin its validation (admin-only, JPEG/PNG/WebP, 10MB cap, site-folder storage).

const mockState = vi.hoisted(() => ({
  role: 'admin' as 'admin' | 'user' | null,
  saved: [] as { bucket: string; site: string; filename: string; bytes: number }[],
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () =>
    mockState.role ? { id: crypto.randomUUID(), email: 'a@test.local', role: mockState.role } : null,
}));
vi.mock('@/lib/site', () => ({
  getAdminSite: async () => ({ id: crypto.randomUUID(), slug: 'freqdom', name: 'Freqdom', domain: null, is_active: true }),
}));
vi.mock('@/lib/storage', () => ({
  saveFile: async (bucket: string, site: string, filename: string, buffer: Buffer) => {
    mockState.saved.push({ bucket, site, filename, bytes: buffer.length });
    return `${bucket}/${site}/${filename}`;
  },
}));

import { POST } from '@/app/api/admin/images/route';

function uploadRequest(file?: File): Request {
  const form = new FormData();
  if (file) form.append('file', file);
  return new Request('http://localhost/api/admin/images', { method: 'POST', body: form });
}

describe('admin image upload route (issue #4)', () => {
  it('rejects non-admins with 403 before touching storage', async () => {
    for (const role of ['user', null] as const) {
      mockState.role = role;
      mockState.saved.length = 0;
      const res = await POST(uploadRequest(new File([Buffer.from('x')], 'a.jpg', { type: 'image/jpeg' })));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ ok: false, error: 'Admin only.' });
      expect(mockState.saved).toEqual([]);
    }
    mockState.role = 'admin';
  });

  it('rejects a missing file', async () => {
    const res = await POST(uploadRequest());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/required/i);
  });

  it('rejects disallowed content types', async () => {
    for (const type of ['image/gif', 'image/svg+xml', 'application/pdf', 'text/plain']) {
      const res = await POST(uploadRequest(new File([Buffer.from('x')], 'f.bin', { type })));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/JPEG, PNG, or WebP/i);
    }
  });

  it('rejects files over the 10MB limit', async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' });
    const res = await POST(uploadRequest(big));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/10MB/i);
  });

  it('stores accepted images under the site folder and returns the public URL', async () => {
    for (const [type, ext] of [['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/webp', '.webp']] as const) {
      mockState.saved.length = 0;
      const res = await POST(uploadRequest(new File([Buffer.from('pixels')], `cover${ext}`, { type })));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(mockState.saved.length).toBe(1);
      expect(mockState.saved[0].bucket).toBe('jdtunes-images');
      expect(mockState.saved[0].site).toBe('freqdom');
      expect(mockState.saved[0].filename.endsWith(ext)).toBe(true);
      expect(json.path).toMatch(/^jdtunes-images\/freqdom\//);
      expect(json.url).toBe(`/api/images?path=${encodeURIComponent(json.path)}`);
    }
  });
});
