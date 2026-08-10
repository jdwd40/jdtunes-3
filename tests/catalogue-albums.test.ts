import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';
import { getAllAlbums, getAlbumsForBrowse, getAlbumBySlug } from '@/lib/catalogue';

// Multi-album regression coverage for Issue #2: several albums per site, browse
// queues assembled per album, slug selection scoped to the active site, and no
// cross-site leakage. Uses the seeded freqdom/kluv sites like the track-level
// isolation test — sites are fixed infrastructure rows.
describe('multiple albums (browse + isolation)', () => {
  let siteA: string;
  let siteB: string;

  const albumA1 = crypto.randomUUID();
  const albumA2 = crypto.randomUUID();
  const albumB1 = crypto.randomUUID();
  const trackA1 = crypto.randomUUID();
  const trackA2 = crypto.randomUUID();
  const trackA3 = crypto.randomUUID();
  const trackB1 = crypto.randomUUID();

  const albumIds: string[] = [albumA1, albumA2, albumB1];
  const trackIds: string[] = [trackA1, trackA2, trackA3, trackB1];

  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteA = bySlug.get('freqdom')!;
    siteB = bySlug.get('kluv')!;
    if (!siteA || !siteB) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    // Two albums on site A (position 1 sorts before position 2), one on site B.
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumA2, 'Multi Test Album A2', 'multi-test-a2', 1, siteA]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumA1, 'Multi Test Album A1', 'multi-test-a1', 2, siteA]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumB1, 'Multi Test Album B1', 'multi-test-b1', 1, siteB]);

    const insertTrack = (id: string, title: string, siteId: string) =>
      query(
        `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, title, `jdtunes-audio/${id}.mp3`, `jdtunes-images/${id}.jpg`, 60, 100, siteId],
      );
    await insertTrack(trackA1, 'Multi Test Track A1', siteA);
    await insertTrack(trackA2, 'Multi Test Track A2', siteA);
    await insertTrack(trackA3, 'Multi Test Track A3', siteA);
    await insertTrack(trackB1, 'Multi Test Track B1', siteB);

    // Album A1 holds two tracks in a deliberate (reversed) order; A2 holds one;
    // B1 holds the other site's track.
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3),($1,$4,$5)', [albumA1, trackA2, 1, trackA1, 2]);
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumA2, trackA3, 1]);
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumB1, trackB1, 1]);
  });

  afterAll(async () => {
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [albumIds]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [trackIds]);
    await closePool();
  });

  it('getAllAlbums returns every album of the site, ordered by position', async () => {
    const albums = await getAllAlbums(siteA);
    const testAlbums = albums.filter((a) => albumIds.includes(a.id));
    expect(testAlbums.map((a) => a.id)).toEqual([albumA2, albumA1]);
  });

  it('getAllAlbums never lists another site\'s albums', async () => {
    const albumsA = await getAllAlbums(siteA);
    const albumsB = await getAllAlbums(siteB);
    expect(albumsA.some((a) => a.id === albumB1)).toBe(false);
    expect(albumsB.some((a) => a.id === albumA1 || a.id === albumA2)).toBe(false);
    expect(albumsB.some((a) => a.id === albumB1)).toBe(true);
  });

  it('getAlbumsForBrowse returns one entry per album with its own playable queue', async () => {
    const browse = (await getAlbumsForBrowse(siteA)).filter((a) => albumIds.includes(a.id));
    expect(browse.map((a) => a.id)).toEqual([albumA2, albumA1]);

    const a1 = browse.find((a) => a.id === albumA1)!;
    const a2 = browse.find((a) => a.id === albumA2)!;

    // Each album carries its own tracks only, in album_tracks.position order.
    expect(a1.trackCount).toBe(2);
    expect(a1.tracks.map((t) => t.id)).toEqual([trackA2, trackA1]);
    expect(a2.trackCount).toBe(1);
    expect(a2.tracks.map((t) => t.id)).toEqual([trackA3]);

    // Queues are ready to play without a second fetch (stream URLs + durations).
    expect(a1.durationSeconds).toBe(120);
    for (const t of [...a1.tracks, ...a2.tracks]) {
      expect(t.streamUrl).toBe(`/api/tracks/${t.id}/stream`);
    }
  });

  it('getAlbumsForBrowse never leaks another site\'s tracks into an album queue', async () => {
    const browseA = await getAlbumsForBrowse(siteA);
    const browseB = await getAlbumsForBrowse(siteB);
    expect(browseA.flatMap((a) => a.tracks).some((t) => t.id === trackB1)).toBe(false);
    expect(browseB.flatMap((a) => a.tracks).some((t) => trackIds.slice(0, 3).includes(t.id))).toBe(false);
  });

  it('getAlbumBySlug selects the requested album with tracks in album order', async () => {
    const album = await getAlbumBySlug(siteA, 'multi-test-a1');
    expect(album?.id).toBe(albumA1);
    expect(album?.tracks.map((t) => t.id)).toEqual([trackA2, trackA1]);
  });

  it('getAlbumBySlug returns null for another site\'s slug (isolation guarantee)', async () => {
    expect(await getAlbumBySlug(siteB, 'multi-test-a1')).toBeNull();
    expect(await getAlbumBySlug(siteA, 'multi-test-b1')).toBeNull();
  });

  it('albums coexist independently: selecting one does not disturb the other', async () => {
    const a1 = await getAlbumBySlug(siteA, 'multi-test-a1');
    const a2 = await getAlbumBySlug(siteA, 'multi-test-a2');
    expect(a1?.tracks.map((t) => t.id)).toEqual([trackA2, trackA1]);
    expect(a2?.tracks.map((t) => t.id)).toEqual([trackA3]);
    // No shared track ids between the two albums.
    const overlap = a1!.tracks.filter((t) => a2!.tracks.some((u) => u.id === t.id));
    expect(overlap).toEqual([]);
  });
});
