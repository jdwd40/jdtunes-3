import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';

// Issue #5: track endpoints of the content management API (list/detail/metadata/artists/
// delete). Real test database with generated rows cleaned up in afterAll; the MP3 upload
// path itself is covered by content-api-upload*.test.ts. Storage deletion is mocked so
// the suite can assert which objects would be removed without touching the filesystem.

const mockState = vi.hoisted(() => ({ deletedObjects: [] as string[] }));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));
vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>();
  return {
    ...actual,
    deleteObject: async (objectPath: string) => {
      mockState.deletedObjects.push(objectPath);
    },
    getPublicImageUrl: (objectPath: string | null) => (objectPath ? `/mock-images/${objectPath}` : null),
  };
});

import { query, closePool } from '@/lib/db';
import { createApiToken } from '@/lib/api-auth';
import { GET as listTracks } from '@/app/api/admin/content/tracks/route';
import { GET as getTrack, PATCH as patchTrack, DELETE as deleteTrack } from '@/app/api/admin/content/tracks/[id]/route';

const runId = crypto.randomUUID().slice(0, 8);

let adminId: string;
let listenerId: string;
let adminToken: string;
let listenerToken: string;
let siteAId: string;
let siteBId: string;

const trackA = crypto.randomUUID(); // freqdom, with artists + album + feature
const trackB = crypto.randomUUID(); // freqdom, search target
const trackKluv = crypto.randomUUID();
const albumA = crypto.randomUUID();
const artistIds = [crypto.randomUUID(), crypto.randomUUID()];
const audioA = `jdtunes-audio/freqdom/${trackA}.mp3`;
const imageA = `jdtunes-images/freqdom/${trackA}.jpg`;

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
const apiReq = (path: string, init: RequestInit = {}, site = 'freqdom') =>
  new Request(`http://localhost/api/admin/content${path}${path.includes('?') ? '&' : '?'}site=${site}`, init);
const jsonReq = (path: string, method: string, body: unknown, token = adminToken, site = 'freqdom') =>
  apiReq(path, { method, headers: { ...bearer(token), 'content-type': 'application/json' }, body: JSON.stringify(body) }, site);

const trackRow = async (id: string) =>
  (await query<Record<string, unknown>>('SELECT * FROM tracks WHERE id=$1', [id])).rows[0];

describe('content API tracks (issue #5)', () => {
  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteAId = bySlug.get('freqdom')!;
    siteBId = bySlug.get('kluv')!;
    if (!siteAId || !siteBId) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    const a = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-tracks-admin-${runId}@test.local`, 'admin',
    ]);
    adminId = a.rows[0].id;
    const l = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-tracks-listener-${runId}@test.local`, 'listener',
    ]);
    listenerId = l.rows[0].id;
    adminToken = (await createApiToken(adminId, `ca-tracks-${runId}`)).token;
    listenerToken = (await createApiToken(listenerId, `ca-tracks-l-${runId}`)).token;

    await query('INSERT INTO artists (id, name, slug, site_id) VALUES ($1,$2,$3,$4), ($5,$6,$7,$8)', [
      artistIds[0], `CA Artist One ${runId}`, `ca-artist-one-${runId}`, siteAId,
      artistIds[1], `CA Artist Two ${runId}`, `ca-artist-two-${runId}`, siteAId,
    ]);
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, genre, description, lyrics, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [trackA, `CA Track Alpha ${runId}`, audioA, imageA, 'rock', 'first description', 'first lyrics', 60, 100, siteAId],
    );
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [trackB, `CA Needle Beta ${runId}`, `jdtunes-audio/freqdom/${trackB}.mp3`, `jdtunes-images/freqdom/${trackB}.jpg`, 60, 100, siteAId],
    );
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [trackKluv, `CA Kluv Track ${runId}`, `jdtunes-audio/kluv/${trackKluv}.mp3`, `jdtunes-images/kluv/${trackKluv}.jpg`, 60, 100, siteBId],
    );
    await query('INSERT INTO track_artists (track_id, artist_id, position) VALUES ($1,$2,0), ($1,$3,1)', [trackA, artistIds[0], artistIds[1]]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [
      albumA, `CA Album ${runId}`, `ca-album-${runId}`, 900, siteAId,
    ]);
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,0)', [albumA, trackA]);
  });

  afterAll(async () => {
    await query('DELETE FROM albums WHERE id=$1', [albumA]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [[trackA, trackB, trackKluv]]);
    // Artists created via PATCH find-or-create carry the run prefix too.
    await query(`DELETE FROM artists WHERE name LIKE 'CA %${runId}' OR id = ANY($1::uuid[])`, [artistIds]);
    await query('DELETE FROM api_tokens WHERE user_id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await query('DELETE FROM profiles WHERE id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await closePool();
  });

  it('rejects unauthenticated and non-admin callers', async () => {
    expect((await listTracks(apiReq('/tracks'))).status).toBe(401);
    expect((await listTracks(apiReq('/tracks', { headers: bearer(listenerToken) }))).status).toBe(403);
    expect((await getTrack(apiReq(`/tracks/${trackA}`), ctx(trackA))).status).toBe(401);
  });

  it('lists tracks with pagination, search and site isolation', async () => {
    const res = await listTracks(apiReq('/tracks', { headers: bearer(adminToken) }));
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.site).toBe('freqdom');
    expect(body.tracks.some((t: { id: string }) => t.id === trackA)).toBe(true);
    expect(body.tracks.some((t: { id: string }) => t.id === trackKluv)).toBe(false);

    const search = await listTracks(apiReq(`/tracks?q=Needle+Beta+${runId}`, { headers: bearer(adminToken) }));
    const found = await search.json();
    expect(found.tracks.map((t: { id: string }) => t.id)).toEqual([trackB]);
    expect(found.total).toBe(1);

    const page = await listTracks(apiReq('/tracks?limit=1&offset=0', { headers: bearer(adminToken) }));
    const pageBody = await page.json();
    expect(pageBody.tracks.length).toBe(1);
    expect(pageBody.limit).toBe(1);

    expect((await listTracks(apiReq('/tracks?limit=abc', { headers: bearer(adminToken) }))).status).toBe(400);

    const kluv = await listTracks(apiReq('/tracks', { headers: bearer(adminToken) }, 'kluv'));
    const kluvBody = await kluv.json();
    expect(kluvBody.tracks.some((t: { id: string }) => t.id === trackKluv)).toBe(true);
    expect(kluvBody.tracks.some((t: { id: string }) => t.id === trackA)).toBe(false);
  });

  it('returns track detail with ordered artists and album memberships', async () => {
    const res = await getTrack(apiReq(`/tracks/${trackA}`, { headers: bearer(adminToken) }), ctx(trackA));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.track.id).toBe(trackA);
    expect(body.track.title).toBe(`CA Track Alpha ${runId}`);
    expect(body.track.artists.map((a: { name: string }) => a.name)).toEqual([`CA Artist One ${runId}`, `CA Artist Two ${runId}`]);
    expect(body.track.albums.map((a: { id: string }) => a.id)).toEqual([albumA]);
    expect(body.track.stream_url).toBe(`/api/tracks/${trackA}/stream`);
    expect(body.track.image_url).toBe(`/mock-images/${imageA}`);
  });

  it('GET detail: 404 for missing/cross-site, 400 for malformed IDs', async () => {
    const missing = crypto.randomUUID();
    expect((await getTrack(apiReq(`/tracks/${missing}`, { headers: bearer(adminToken) }), ctx(missing))).status).toBe(404);
    expect((await getTrack(apiReq(`/tracks/${trackKluv}`, { headers: bearer(adminToken) }), ctx(trackKluv))).status).toBe(404);
    expect((await getTrack(apiReq(`/tracks/${trackKluv}`, { headers: bearer(adminToken) }, 'kluv'), ctx(trackKluv))).status).toBe(200);
    expect((await getTrack(apiReq('/tracks/nope', { headers: bearer(adminToken) }), ctx('nope'))).status).toBe(400);
  });

  it('PATCH applies partial metadata updates and leaves omitted keys unchanged', async () => {
    const res = await patchTrack(jsonReq(`/tracks/${trackB}`, 'PATCH', { genre: 'ambient' }), ctx(trackB));
    expect(res.status).toBe(200);
    const row = await trackRow(trackB);
    expect(row.genre).toBe('ambient');
    expect(row.title).toBe(`CA Needle Beta ${runId}`);

    // Explicit null/"" clears a field; omitted keys keep their values.
    const res2 = await patchTrack(jsonReq(`/tracks/${trackB}`, 'PATCH', { genre: null, description: 'new desc' }), ctx(trackB));
    expect(res2.status).toBe(200);
    const row2 = await trackRow(trackB);
    expect(row2.genre).toBeNull();
    expect(row2.description).toBe('new desc');
    expect(row2.title).toBe(`CA Needle Beta ${runId}`);
  });

  it('PATCH validates input without writing anything on failure', async () => {
    const before = await trackRow(trackA);
    const bad = [
      { title: '  ' },
      { youtube_id: 'too-short' },
      { genre: 42 },
      {},
    ];
    for (const body of bad) {
      expect((await patchTrack(jsonReq(`/tracks/${trackA}`, 'PATCH', body), ctx(trackA))).status).toBe(400);
    }
    // Regression: an invalid artists payload must not leave a half-applied metadata patch.
    const half = await patchTrack(jsonReq(`/tracks/${trackA}`, 'PATCH', { genre: 'SHOULD-NOT-STICK', artists: 'not-an-array' }), ctx(trackA));
    expect(half.status).toBe(400);
    const after = await trackRow(trackA);
    expect(after.title).toBe(before.title);
    expect(after.genre).toBe(before.genre);
    expect(after.youtube_id).toBe(before.youtube_id);
  });

  it('PATCH replaces the artist list (find-or-create, ordered, case-insensitive reuse)', async () => {
    const res = await patchTrack(jsonReq(`/tracks/${trackB}`, 'PATCH', { artists: [`CA New One ${runId}`, ` ca artist one ${runId} `] }), ctx(trackB));
    expect(res.status).toBe(200);
    const body = await res.json();
    // Second name matches the seeded artist case-insensitively → no duplicate row.
    expect(body.track.artists.map((a: { name: string }) => a.name)).toEqual([`CA New One ${runId}`, `CA Artist One ${runId}`]);
    const dupes = await query('SELECT id FROM artists WHERE lower(name)=lower($1) AND site_id=$2', [`ca artist one ${runId}`, siteAId]);
    expect(dupes.rows.length).toBe(1);

    // Replace again with a single artist.
    const res2 = await patchTrack(jsonReq(`/tracks/${trackB}`, 'PATCH', { artists: [`CA Solo ${runId}`] }), ctx(trackB));
    expect((await res2.json()).track.artists.map((a: { name: string }) => a.name)).toEqual([`CA Solo ${runId}`]);

    // Empty artist list is rejected and the previous list survives.
    expect((await patchTrack(jsonReq(`/tracks/${trackB}`, 'PATCH', { artists: [] }), ctx(trackB))).status).toBe(400);
    expect((await patchTrack(jsonReq(`/tracks/${trackB}`, 'PATCH', { artists: ['  '] }), ctx(trackB))).status).toBe(400);
    const kept = await query('SELECT artist_id FROM track_artists WHERE track_id=$1', [trackB]);
    expect(kept.rows.length).toBe(1);
  });

  it('PATCH: 404 for missing/cross-site tracks', async () => {
    const missing = crypto.randomUUID();
    expect((await patchTrack(jsonReq(`/tracks/${missing}`, 'PATCH', { genre: 'x' }), ctx(missing))).status).toBe(404);
    expect((await patchTrack(jsonReq(`/tracks/${trackKluv}`, 'PATCH', { genre: 'hijack' }), ctx(trackKluv))).status).toBe(404);
    expect((await trackRow(trackKluv))).toMatchObject({ genre: null });
  });

  it('DELETE removes the track, its memberships/features and stored objects', async () => {
    await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('track', $1, 999, $2)", [trackA, siteAId]);
    mockState.deletedObjects.length = 0;

    const res = await deleteTrack(apiReq(`/tracks/${trackA}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(trackA));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    expect((await query('SELECT 1 FROM tracks WHERE id=$1', [trackA])).rows.length).toBe(0);
    expect((await query('SELECT 1 FROM track_artists WHERE track_id=$1', [trackA])).rows.length).toBe(0);
    expect((await query('SELECT 1 FROM album_tracks WHERE track_id=$1', [trackA])).rows.length).toBe(0);
    expect((await query("SELECT 1 FROM homepage_features WHERE feature_type='track' AND ref_id=$1", [trackA])).rows.length).toBe(0);
    expect(mockState.deletedObjects).toEqual([audioA, imageA]);
    // Album itself survives the track deletion.
    expect((await query('SELECT 1 FROM albums WHERE id=$1', [albumA])).rows.length).toBe(1);
  });

  it('DELETE: 404 on repeat/cross-site, 400 on malformed ID', async () => {
    expect((await deleteTrack(apiReq(`/tracks/${trackA}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(trackA))).status).toBe(404);
    expect((await deleteTrack(apiReq(`/tracks/${trackKluv}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(trackKluv))).status).toBe(404);
    expect((await query('SELECT 1 FROM tracks WHERE id=$1', [trackKluv])).rows.length).toBe(1);
    expect((await deleteTrack(apiReq('/tracks/bad', { method: 'DELETE', headers: bearer(adminToken) }), ctx('bad'))).status).toBe(400);
  });
});
