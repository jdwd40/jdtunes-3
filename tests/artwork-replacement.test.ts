import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';

// Issue #4: track & album artwork replacement. Exercises the real server actions against
// the test database with auth/site/storage boundaries mocked, matching the conventions of
// album-track-management.test.ts (seeded freqdom/kluv sites, generated rows cleaned up).

const mockState = vi.hoisted(() => ({
  isAdmin: true,
  deletedObjects: [] as string[],
}));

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
vi.mock('@/lib/site', () => ({
  ADMIN_SITE_COOKIE: 'freqdom_admin_site',
  // Admin tests always act on freqdom; kluv rows exist to prove cross-site rejection.
  getAdminSite: async () => {
    const { query: q } = await import('@/lib/db');
    const r = await q('SELECT * FROM sites WHERE slug = $1', ['freqdom']);
    return r.rows[0];
  },
  getSiteBySlug: async () => null,
}));
vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>();
  return {
    ...actual,
    deleteObject: async (objectPath: string) => {
      mockState.deletedObjects.push(objectPath);
    },
    objectExists: async () => true,
    getPublicImageUrl: (objectPath: string | null) => (objectPath ? `/mock-images/${objectPath}` : null),
  };
});

import { setTrackImageAction, setAlbumImageAction } from '@/app/actions/admin';

const NEW_COVER = `jdtunes-images/freqdom/${crypto.randomUUID()}.jpg`;

describe('artwork replacement (issue #4)', () => {
  let siteA: string;
  let siteB: string;

  const trackA = crypto.randomUUID();
  const trackB = crypto.randomUUID(); // kluv-owned
  const albumA = crypto.randomUUID();
  const albumB = crypto.randomUUID(); // kluv-owned
  const oldTrackCover = `jdtunes-images/freqdom/old-track-${crypto.randomUUID()}.jpg`;
  const oldAlbumCover = `jdtunes-images/freqdom/old-album-${crypto.randomUUID()}.jpg`;

  const trackImage = async (id: string) =>
    (await query<{ image_path: string | null }>('SELECT image_path FROM tracks WHERE id=$1', [id])).rows[0]?.image_path;
  const albumCover = async (id: string) =>
    (await query<{ cover_path: string | null }>('SELECT cover_path FROM albums WHERE id=$1', [id])).rows[0]?.cover_path;

  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteA = bySlug.get('freqdom')!;
    siteB = bySlug.get('kluv')!;
    if (!siteA || !siteB) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [trackA, 'AW Test Track A', `jdtunes-audio/${trackA}.mp3`, oldTrackCover, 60, 100, siteA],
    );
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [trackB, 'AW Test Track B', `jdtunes-audio/${trackB}.mp3`, `jdtunes-images/kluv/${trackB}.jpg`, 60, 100, siteB],
    );
    await query('INSERT INTO albums (id, title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,$4,$5,$6)', [
      albumA, 'AW Test Album A', 'aw-test-a', oldAlbumCover, 95, siteA,
    ]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [
      albumB, 'AW Test Album B', 'aw-test-b', 95, siteB,
    ]);
  });

  afterAll(async () => {
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [[albumA, albumB]]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [[trackA, trackB]]);
    await closePool();
  });

  it('requires admin', async () => {
    mockState.isAdmin = false;
    try {
      expect(await setTrackImageAction(trackA, NEW_COVER)).toEqual({ ok: false, error: 'Admin only.' });
      expect(await setAlbumImageAction(albumA, NEW_COVER)).toEqual({ ok: false, error: 'Admin only.' });
    } finally {
      mockState.isAdmin = true;
    }
    expect(await trackImage(trackA)).toBe(oldTrackCover);
    expect(await albumCover(albumA)).toBe(oldAlbumCover);
  });

  it('replaces track artwork, deletes the old object, and keeps IDs stable', async () => {
    mockState.deletedObjects.length = 0;
    const res = await setTrackImageAction(trackA, NEW_COVER);
    expect(res).toEqual({ ok: true });
    expect(await trackImage(trackA)).toBe(NEW_COVER);
    expect(mockState.deletedObjects).toEqual([oldTrackCover]);
    // Same row, same audio — no recreation involved.
    const row = await query<{ audio_path: string }>('SELECT audio_path FROM tracks WHERE id=$1', [trackA]);
    expect(row.rows[0].audio_path).toBe(`jdtunes-audio/${trackA}.mp3`);
  });

  it('replaces album artwork and deletes the old object', async () => {
    const newAlbumCover = `jdtunes-images/freqdom/${crypto.randomUUID()}.png`;
    mockState.deletedObjects.length = 0;
    const res = await setAlbumImageAction(albumA, newAlbumCover);
    expect(res).toEqual({ ok: true });
    expect(await albumCover(albumA)).toBe(newAlbumCover);
    expect(mockState.deletedObjects).toEqual([oldAlbumCover]);
  });

  it('rejects paths outside the current site folder without touching existing artwork', async () => {
    const before = await trackImage(trackA);
    for (const bad of [
      `jdtunes-images/kluv/${crypto.randomUUID()}.jpg`, // another site's folder
      `jdtunes-audio/freqdom/${crypto.randomUUID()}.mp3`, // wrong bucket
      'jdtunes-images/../secret.jpg', // traversal
      `jdtunes-images/${crypto.randomUUID()}.jpg`, // legacy top-level, not site-owned
      '/etc/passwd',
      '',
    ]) {
      mockState.deletedObjects.length = 0;
      const res = await setTrackImageAction(trackA, bad);
      expect(res).toEqual({ ok: false, error: 'Invalid image path.' });
      expect(await trackImage(trackA)).toBe(before);
      expect(mockState.deletedObjects).toEqual([]);
    }
  });

  it('rejects tracks and albums owned by another site', async () => {
    expect(await setTrackImageAction(trackB, NEW_COVER)).toEqual({ ok: false, error: 'Track not found.' });
    expect(await setAlbumImageAction(albumB, NEW_COVER)).toEqual({ ok: false, error: 'Album not found.' });
  });

  it('rejects malformed IDs without a database cast failure', async () => {
    expect(await setTrackImageAction('not-a-uuid', NEW_COVER)).toEqual({ ok: false, error: 'Track not found.' });
    expect(await setAlbumImageAction('not-a-uuid', NEW_COVER)).toEqual({ ok: false, error: 'Album not found.' });
  });

  it('cleans up the fresh upload when the target row does not exist', async () => {
    const orphan = `jdtunes-images/freqdom/${crypto.randomUUID()}.webp`;
    mockState.deletedObjects.length = 0;
    const res = await setAlbumImageAction(crypto.randomUUID(), orphan);
    expect(res).toEqual({ ok: false, error: 'Album not found.' });
    expect(mockState.deletedObjects).toEqual([orphan]);
  });

  it('keeps the replaced object when another row still references it', async () => {
    // Share the track's current cover with the album, then replace the track cover:
    // the shared file must survive because the album still uses it.
    const shared = `jdtunes-images/freqdom/shared-${crypto.randomUUID()}.jpg`;
    expect((await setTrackImageAction(trackA, shared)).ok).toBe(true);
    await query('UPDATE albums SET cover_path=$2 WHERE id=$1', [albumA, shared]);

    const newer = `jdtunes-images/freqdom/${crypto.randomUUID()}.jpg`;
    mockState.deletedObjects.length = 0;
    expect(await setTrackImageAction(trackA, newer)).toEqual({ ok: true });
    expect(mockState.deletedObjects).toEqual([]); // shared file still referenced by albumA
    expect(await albumCover(albumA)).toBe(shared);
  });
});
