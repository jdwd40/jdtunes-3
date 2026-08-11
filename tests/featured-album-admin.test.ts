import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';

// Issue #14: admin server action for the featured-album setting. Exercises the real
// action against the test database with the auth boundary mocked (same convention as
// album-track-management.test.ts); the admin-selected site is freqdom.

const mockState = vi.hoisted(() => ({ isAdmin: true }));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));
vi.mock('@/lib/auth', () => ({
  requireAdmin: async () => {
    if (!mockState.isAdmin) throw new Error('UNAUTHORIZED');
    return { id: crypto.randomUUID(), email: 'admin@test.local', role: 'admin' };
  },
  createInvitation: async () => ({ id: '', token: '' }),
  createProfile: async () => null,
  setPassword: async () => {},
  disableUser: async () => {},
  enableUser: async () => {},
}));

import { setFeaturedAlbumAction } from '@/app/actions/admin';
import { getFeaturedAlbumId } from '@/lib/content-admin';

const runId = crypto.randomUUID().slice(0, 8);

describe('featured album admin action (issue #14)', () => {
  let siteA: string; // freqdom
  let siteB: string; // kluv
  const albumA1 = crypto.randomUUID();
  const albumA2 = crypto.randomUUID();
  const albumB1 = crypto.randomUUID();

  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteA = bySlug.get('freqdom')!;
    siteB = bySlug.get('kluv')!;
    for (const [id, title, site] of [
      [albumA1, `FA Action ${runId} One`, siteA],
      [albumA2, `FA Action ${runId} Two`, siteA],
      [albumB1, `FA Action ${runId} Kluv`, siteB],
    ] as const) {
      await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,999,$4)', [
        id, title, `fa-action-${runId}-${id.slice(0, 4)}`, site,
      ]);
    }
    await query('DELETE FROM site_featured_albums WHERE site_id = $1', [siteA]);
  });

  afterAll(async () => {
    await query('DELETE FROM site_featured_albums WHERE site_id = ANY($1::uuid[])', [[siteA, siteB]]);
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [[albumA1, albumA2, albumB1]]);
    await closePool();
  });

  it('sets, changes and clears the featured album for the admin-selected site', async () => {
    expect(await getFeaturedAlbumId(siteA)).toBeNull();

    expect(await setFeaturedAlbumAction(albumA1)).toEqual({ ok: true });
    expect(await getFeaturedAlbumId(siteA)).toBe(albumA1);

    expect(await setFeaturedAlbumAction(albumA2)).toEqual({ ok: true });
    expect(await getFeaturedAlbumId(siteA)).toBe(albumA2);
    const rows = await query('SELECT COUNT(*)::int AS n FROM site_featured_albums WHERE site_id=$1', [siteA]);
    expect(rows.rows[0].n).toBe(1);

    expect(await setFeaturedAlbumAction(null)).toEqual({ ok: true });
    expect(await getFeaturedAlbumId(siteA)).toBeNull();
  });

  it('rejects cross-site, unknown and malformed album IDs without writing', async () => {
    for (const bad of [albumB1, crypto.randomUUID(), 'not-a-uuid']) {
      expect(await setFeaturedAlbumAction(bad)).toEqual({ ok: false, error: 'Album not found.' });
    }
    expect(await getFeaturedAlbumId(siteA)).toBeNull();
    expect((await query('SELECT 1 FROM site_featured_albums WHERE site_id=$1', [siteA])).rows.length).toBe(0);
  });

  it('requires admin', async () => {
    mockState.isAdmin = false;
    try {
      expect(await setFeaturedAlbumAction(albumA1)).toEqual({ ok: false, error: 'Admin only.' });
      expect(await setFeaturedAlbumAction(null)).toEqual({ ok: false, error: 'Admin only.' });
    } finally {
      mockState.isAdmin = true;
    }
    expect(await getFeaturedAlbumId(siteA)).toBeNull();
  });
});
