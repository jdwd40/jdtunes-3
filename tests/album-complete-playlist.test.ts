import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';
import { getAlbumBySlug, getAlbumsForBrowse } from '@/lib/catalogue';

// Issue #11 regression coverage: an album containing N tracks must display all
// N tracks in saved album_tracks.position order, and Play Album (the browse
// queue) must use the exact same complete ordered collection — no pagination,
// limit, filter, or presentation loss, on any of the three sites.
//
// TRACK_COUNT deliberately exceeds every page-size/limit used elsewhere in the
// app (8/12/20/30), so a hidden LIMIT or slice would fail these tests.
const TRACK_COUNT = 45;

describe('complete album playlist (issue #11)', () => {
  let siteFreqdom: string;
  let siteKluv: string;
  let siteDelayvector: string;

  const runId = crypto.randomUUID().slice(0, 8);
  const albumF = crypto.randomUUID();
  const albumK = crypto.randomUUID();
  const albumD = crypto.randomUUID();
  const slugF = `cap-f-${runId}`;
  const slugK = `cap-k-${runId}`;
  const slugD = `cap-d-${runId}`;

  // Freqdom album tracks; expected display order is the reverse of creation
  // order (position p holds track created (TRACK_COUNT-1-p)-th), so ordering
  // can only pass if it follows album_tracks.position.
  const trackFIds: string[] = Array.from({ length: TRACK_COUNT }, () => crypto.randomUUID());
  const trackK = crypto.randomUUID();
  const trackD = crypto.randomUUID();

  // Saved ground-truth order: position p -> trackFIds[TRACK_COUNT - 1 - p].
  const expectedOrder = [...trackFIds].reverse();

  const allAlbumIds = [albumF, albumK, albumD];
  const allTrackIds = [...trackFIds, trackK, trackD];

  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv','delayvector')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteFreqdom = bySlug.get('freqdom')!;
    siteKluv = bySlug.get('kluv')!;
    siteDelayvector = bySlug.get('delayvector')!;
    if (!siteFreqdom || !siteKluv || !siteDelayvector) {
      throw new Error('freqdom/kluv/delayvector sites not found — run the multisite migration first.');
    }

    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumF, 'CAP Album F', slugF, 70, siteFreqdom]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumK, 'CAP Album K', slugK, 70, siteKluv]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [albumD, 'CAP Album D', slugD, 70, siteDelayvector]);

    const insertTrack = (id: string, title: string, siteId: string) =>
      query(
        `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, title, `jdtunes-audio/${id}.mp3`, `jdtunes-images/${id}.jpg`, 60, 100, siteId],
      );

    for (let i = 0; i < TRACK_COUNT; i++) {
      await insertTrack(trackFIds[i], `CAP Track F${i}`, siteFreqdom);
    }
    await insertTrack(trackK, 'CAP Track K', siteKluv);
    await insertTrack(trackD, 'CAP Track D', siteDelayvector);

    // Membership written in descending position order: insertion order must not
    // influence the saved (position) order.
    for (let p = TRACK_COUNT - 1; p >= 0; p--) {
      await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [
        albumF,
        trackFIds[TRACK_COUNT - 1 - p],
        p,
      ]);
    }
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumK, trackK, 0]);
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumD, trackD, 0]);
  });

  afterAll(async () => {
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [allAlbumIds]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [allTrackIds]);
    await closePool();
  });

  it('getAlbumBySlug returns every assigned track, in saved position order', async () => {
    const album = await getAlbumBySlug(siteFreqdom, slugF);
    expect(album?.tracks.length).toBe(TRACK_COUNT);
    expect(album?.tracks.map((t) => t.id)).toEqual(expectedOrder);
  });

  it('displayed order matches the raw saved membership order exactly', async () => {
    const saved = await query<{ track_id: string }>(
      'SELECT track_id FROM album_tracks WHERE album_id = $1 ORDER BY position',
      [albumF],
    );
    expect(saved.rows.length).toBe(TRACK_COUNT);
    const album = await getAlbumBySlug(siteFreqdom, slugF);
    expect(album?.tracks.map((t) => t.id)).toEqual(saved.rows.map((r) => r.track_id));
  });

  it('Play Album (browse queue) uses the exact same complete ordered collection', async () => {
    const detail = await getAlbumBySlug(siteFreqdom, slugF);
    const browse = await getAlbumsForBrowse(siteFreqdom);
    const entry = browse.find((a) => a.id === albumF);
    expect(entry).toBeDefined();
    expect(entry!.trackCount).toBe(TRACK_COUNT);
    // Identical id sequence as the displayed playlist — no truncation, no reorder.
    expect(entry!.tracks.map((t) => t.id)).toEqual(detail!.tracks.map((t) => t.id));
    // Every queued track is playable without a second fetch.
    for (const t of entry!.tracks) {
      expect(t.streamUrl).toBe(`/api/tracks/${t.id}/stream`);
    }
    expect(entry!.durationSeconds).toBe(TRACK_COUNT * 60);
  });

  it('never leaks the album or its tracks into the other sites', async () => {
    expect(await getAlbumBySlug(siteKluv, slugF)).toBeNull();
    expect(await getAlbumBySlug(siteDelayvector, slugF)).toBeNull();
    expect(await getAlbumBySlug(siteFreqdom, slugK)).toBeNull();
    expect(await getAlbumBySlug(siteFreqdom, slugD)).toBeNull();

    const browseK = await getAlbumsForBrowse(siteKluv);
    const browseD = await getAlbumsForBrowse(siteDelayvector);
    expect(browseK.flatMap((a) => a.tracks).some((t) => trackFIds.includes(t.id))).toBe(false);
    expect(browseD.flatMap((a) => a.tracks).some((t) => trackFIds.includes(t.id))).toBe(false);
    expect(browseK.some((a) => a.id === albumF || a.id === albumD)).toBe(false);
    expect(browseD.some((a) => a.id === albumF || a.id === albumK)).toBe(false);
  });

  it('each site sees its own album complete and in order', async () => {
    const k = await getAlbumBySlug(siteKluv, slugK);
    const d = await getAlbumBySlug(siteDelayvector, slugD);
    expect(k?.tracks.map((t) => t.id)).toEqual([trackK]);
    expect(d?.tracks.map((t) => t.id)).toEqual([trackD]);
  });
});
