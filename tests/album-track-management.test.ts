import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';
import { getAlbumBySlug } from '@/lib/catalogue';

// Issue #3: track ordering + album assignment. Exercises the real server actions
// against the test database with auth/site/storage boundaries mocked. Uses the
// seeded freqdom/kluv sites like the other catalogue integration tests.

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
vi.mock('@/lib/storage', () => ({
  deleteObject: async (objectPath: string) => {
    mockState.deletedObjects.push(objectPath);
  },
  getPublicImageUrl: (objectPath: string | null) => (objectPath ? `/mock-images/${objectPath}` : null),
}));

import { setAlbumTracksAction, setPlaylistTracksAction, deleteTrackAction } from '@/app/actions/admin';

describe('album track management (issue #3)', () => {
  let siteA: string;
  let siteB: string;

  const albumA1 = crypto.randomUUID();
  const albumA2 = crypto.randomUUID();
  const albumB1 = crypto.randomUUID();
  const playlistA1 = crypto.randomUUID();
  const trackA1 = crypto.randomUUID();
  const trackA2 = crypto.randomUUID();
  const trackA3 = crypto.randomUUID();
  const trackB1 = crypto.randomUUID();

  const albumIds = [albumA1, albumA2, albumB1];
  const trackIds = [trackA1, trackA2, trackA3, trackB1];

  const insertTrack = (id: string, title: string, siteId: string) =>
    query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, title, `jdtunes-audio/${id}.mp3`, `jdtunes-images/${id}.jpg`, 60, 100, siteId],
    );

  const albumMembership = async (albumId: string) => {
    const res = await query<{ track_id: string; position: number }>(
      'SELECT track_id, position FROM album_tracks WHERE album_id=$1 ORDER BY position',
      [albumId],
    );
    return res.rows;
  };

  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteA = bySlug.get('freqdom')!;
    siteB = bySlug.get('kluv')!;
    if (!siteA || !siteB) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumA1, 'TM Test Album A1', 'tm-test-a1', 90, siteA]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumA2, 'TM Test Album A2', 'tm-test-a2', 91, siteA]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumB1, 'TM Test Album B1', 'tm-test-b1', 90, siteB]);
    await query('INSERT INTO playlists (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [playlistA1, 'TM Test Playlist A1', 'tm-test-pl-a1', 90, siteA]);

    await insertTrack(trackA1, 'TM Test Track A1', siteA);
    await insertTrack(trackA2, 'TM Test Track A2', siteA);
    await insertTrack(trackA3, 'TM Test Track A3', siteA);
    await insertTrack(trackB1, 'TM Test Track B1', siteB);
  });

  afterAll(async () => {
    await query('DELETE FROM playlists WHERE id = $1', [playlistA1]);
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [albumIds]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [trackIds]);
    await closePool();
  });

  it('assigns existing tracks to an album without re-uploading audio', async () => {
    // trackA1 starts standalone (no album_tracks row anywhere).
    expect((await albumMembership(albumA1)).length).toBe(0);

    const res = await setAlbumTracksAction(albumA1, [trackA1, trackA2, trackA3]);
    expect(res).toEqual({ ok: true });

    const members = await albumMembership(albumA1);
    expect(members.map((m) => m.track_id)).toEqual([trackA1, trackA2, trackA3]);
    expect(members.map((m) => m.position)).toEqual([0, 1, 2]);

    // The track row (and its audio) is untouched by assignment.
    const track = await query<{ audio_path: string }>('SELECT audio_path FROM tracks WHERE id=$1', [trackA1]);
    expect(track.rows[0].audio_path).toBe(`jdtunes-audio/${trackA1}.mp3`);
  });

  it('persists reordered positions and drives the public album order', async () => {
    const res = await setAlbumTracksAction(albumA1, [trackA3, trackA1, trackA2]);
    expect(res).toEqual({ ok: true });

    // Public read path (album page / Play Album / autoplay-next source).
    const album = await getAlbumBySlug(siteA, 'tm-test-a1');
    expect(album?.tracks.map((t) => t.id)).toEqual([trackA3, trackA1, trackA2]);

    const members = await albumMembership(albumA1);
    expect(members.map((m) => m.position)).toEqual([0, 1, 2]);
  });

  it('moves a track between albums without deleting it', async () => {
    // Add trackA1 to the second album while it is still in the first.
    expect((await setAlbumTracksAction(albumA2, [trackA1])).ok).toBe(true);
    expect((await albumMembership(albumA1)).some((m) => m.track_id === trackA1)).toBe(true);
    expect((await albumMembership(albumA2)).map((m) => m.track_id)).toEqual([trackA1]);

    // Removing it from the first album completes the "move"; the track survives.
    expect((await setAlbumTracksAction(albumA1, [trackA1, trackA2])).ok).toBe(true);
    expect((await setAlbumTracksAction(albumA1, [trackA2])).ok).toBe(true);
    expect((await albumMembership(albumA1)).map((m) => m.track_id)).toEqual([trackA2]);
    expect((await albumMembership(albumA2)).map((m) => m.track_id)).toEqual([trackA1]);
    const stillThere = await query('SELECT 1 FROM tracks WHERE id=$1', [trackA1]);
    expect(stillThere.rows.length).toBe(1);
  });

  it('accepts an empty list, clearing the album while tracks stay standalone', async () => {
    const res = await setAlbumTracksAction(albumA2, []);
    expect(res).toEqual({ ok: true });
    expect((await albumMembership(albumA2)).length).toBe(0);
    const tracks = await query('SELECT id FROM tracks WHERE id = ANY($1::uuid[])', [trackIds]);
    expect(tracks.rows.length).toBe(4);
  });

  it('dedupes repeated IDs, keeping the first occurrence', async () => {
    const res = await setAlbumTracksAction(albumA1, [trackA2, trackA2, trackA3, trackA2]);
    expect(res).toEqual({ ok: true });
    const members = await albumMembership(albumA1);
    expect(members.map((m) => m.track_id)).toEqual([trackA2, trackA3]);
  });

  it('rejects unknown track IDs without touching existing membership', async () => {
    const res = await setAlbumTracksAction(albumA1, [trackA2, crypto.randomUUID()]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/not found/i);
    expect((await albumMembership(albumA1)).map((m) => m.track_id)).toEqual([trackA2, trackA3]);
  });

  it('rejects tracks owned by another site (same-site assignment)', async () => {
    const res = await setAlbumTracksAction(albumA1, [trackB1]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/not found/i);
    expect((await albumMembership(albumA1)).length).toBe(2);
  });

  it('rejects malformed IDs with a clear error instead of a database cast failure', async () => {
    const res = await setAlbumTracksAction(albumA1, ['not-a-uuid']);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/invalid/i);
    expect((await albumMembership(albumA1)).length).toBe(2);
  });

  it('rejects albums owned by another site', async () => {
    const res = await setAlbumTracksAction(albumB1, [trackA1]);
    expect(res).toEqual({ ok: false, error: 'Album not found.' });
  });

  it('requires admin', async () => {
    mockState.isAdmin = false;
    try {
      const res = await setAlbumTracksAction(albumA1, [trackA1]);
      expect(res).toEqual({ ok: false, error: 'Admin only.' });
    } finally {
      mockState.isAdmin = true;
    }
  });

  it('deleteTrackAction cascades album membership and clears feature rows', async () => {
    // Feature trackA3 (homepage_features has no FK — the action must clear it).
    await query(
      "INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('track', $1, $2, $3)",
      [trackA3, 900, siteA],
    );
    mockState.deletedObjects.length = 0;

    const res = await deleteTrackAction(trackA3);
    expect(res).toEqual({ ok: true });

    expect((await query('SELECT 1 FROM tracks WHERE id=$1', [trackA3])).rows.length).toBe(0);
    expect((await albumMembership(albumA1)).map((m) => m.track_id)).toEqual([trackA2]);
    expect((await query("SELECT 1 FROM homepage_features WHERE feature_type='track' AND ref_id=$1", [trackA3])).rows.length).toBe(0);
    expect(mockState.deletedObjects).toContain(`jdtunes-audio/${trackA3}.mp3`);
    expect(mockState.deletedObjects).toContain(`jdtunes-images/${trackA3}.jpg`);
  });

  it('deleteTrackAction refuses another site\'s track', async () => {
    const res = await deleteTrackAction(trackB1);
    expect(res).toEqual({ ok: false, error: 'Track not found.' });
    expect((await query('SELECT 1 FROM tracks WHERE id=$1', [trackB1])).rows.length).toBe(1);
  });

  it('applies the same validation to playlist membership (shared arranger)', async () => {
    expect((await setPlaylistTracksAction(playlistA1, [trackA1, trackA2])).ok).toBe(true);
    const bad = await setPlaylistTracksAction(playlistA1, [trackA1, crypto.randomUUID()]);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/not found/i);
    const rows = await query<{ track_id: string }>('SELECT track_id FROM playlist_tracks WHERE playlist_id=$1 ORDER BY position', [playlistA1]);
    expect(rows.rows.map((r) => r.track_id)).toEqual([trackA1, trackA2]);
  });
});
