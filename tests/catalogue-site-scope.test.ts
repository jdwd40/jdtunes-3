import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import { query, closePool } from '@/lib/db';
import { getLatestTracks, getTrackById } from '@/lib/catalogue';

// Uses the two seeded multisite rows (freqdom/kluv) rather than creating sites — sites are
// fixed infrastructure rows, not something this layer creates.
describe('catalogue site isolation', () => {
  let siteA: string;
  let siteB: string;
  let trackA: string;
  let trackB: string;

  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteA = bySlug.get('freqdom')!;
    siteB = bySlug.get('kluv')!;
    if (!siteA || !siteB) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    trackA = crypto.randomUUID();
    trackB = crypto.randomUUID();
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [trackA, 'Isolation Test Track A', 'jdtunes-audio/isolation-test-a.mp3', 'jdtunes-images/isolation-test-a.jpg', 10, 100, siteA],
    );
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [trackB, 'Isolation Test Track B', 'jdtunes-audio/isolation-test-b.mp3', 'jdtunes-images/isolation-test-b.jpg', 10, 100, siteB],
    );
  });

  afterAll(async () => {
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [[trackA, trackB]]);
    await closePool();
  });

  it('getTrackById returns the track for its own site', async () => {
    const found = await getTrackById(siteA, trackA);
    expect(found?.id).toBe(trackA);
  });

  it('getTrackById returns null when the track belongs to another site', async () => {
    expect(await getTrackById(siteA, trackB)).toBeNull();
    expect(await getTrackById(siteB, trackA)).toBeNull();
  });

  it('getLatestTracks never leaks another site\'s tracks', async () => {
    const tracksA = await getLatestTracks(siteA, 500);
    const tracksB = await getLatestTracks(siteB, 500);
    expect(tracksA.some((t) => t.id === trackB)).toBe(false);
    expect(tracksB.some((t) => t.id === trackA)).toBe(false);
    expect(tracksA.some((t) => t.id === trackA)).toBe(true);
    expect(tracksB.some((t) => t.id === trackB)).toBe(true);
  });
});
