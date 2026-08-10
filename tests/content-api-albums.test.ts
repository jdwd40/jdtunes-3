import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';

// Issue #5: album endpoints of the content management API. Real test database with
// generated rows (cleaned up in afterAll); cache/headers boundaries mocked. Auth is a
// real bearer API token; site scoping goes through ?site= (getSiteBySlug) so no cookie
// setup is needed.

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

import { query, closePool } from '@/lib/db';
import { createApiToken } from '@/lib/api-auth';
import { GET as listAlbums, POST as createAlbum } from '@/app/api/admin/content/albums/route';
import { GET as getAlbum, PATCH as patchAlbum, DELETE as deleteAlbum } from '@/app/api/admin/content/albums/[id]/route';
import { PUT as putAlbumTracks } from '@/app/api/admin/content/albums/[id]/tracks/route';

const runId = crypto.randomUUID().slice(0, 8);
const FREQDOM = 'freqdom';
const KLUV = 'kluv';

let adminId: string;
let listenerId: string;
let adminToken: string;
let listenerToken: string;
let siteAId: string; // freqdom
let siteBId: string; // kluv

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

const apiReq = (path: string, init: RequestInit = {}, site: string | null = FREQDOM) =>
  new Request(`http://localhost/api/admin/content${path}${site ? `?site=${site}` : ''}`, init);

const jsonReq = (path: string, method: string, body: unknown, token = adminToken, site: string | null = FREQDOM) =>
  apiReq(path, { method, headers: { ...bearer(token), 'content-type': 'application/json' }, body: JSON.stringify(body) }, site);

// Tracks seeded directly for the membership tests.
const trackIds = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
const kluvTrackId = crypto.randomUUID();
const createdAlbumIds: string[] = [];

async function makeAlbum(title: string, site = FREQDOM): Promise<string> {
  const res = await createAlbum(jsonReq('/albums', 'POST', { title }, adminToken, site));
  expect(res.status).toBe(201);
  const body = await res.json();
  createdAlbumIds.push(body.album.id);
  return body.album.id as string;
}

const detailTracks = async (albumId: string, site = FREQDOM) => {
  const res = await getAlbum(apiReq(`/albums/${albumId}`, { headers: bearer(adminToken) }, site), ctx(albumId));
  expect(res.status).toBe(200);
  return (await res.json()).album;
};

describe('content API albums (issue #5)', () => {
  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteAId = bySlug.get(FREQDOM)!;
    siteBId = bySlug.get(KLUV)!;
    if (!siteAId || !siteBId) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    const a = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-albums-admin-${runId}@test.local`, 'admin',
    ]);
    adminId = a.rows[0].id;
    const l = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-albums-listener-${runId}@test.local`, 'listener',
    ]);
    listenerId = l.rows[0].id;
    adminToken = (await createApiToken(adminId, `ca-albums-${runId}`)).token;
    listenerToken = (await createApiToken(listenerId, `ca-albums-l-${runId}`)).token;

    for (let i = 0; i < trackIds.length; i++) {
      await query(
        `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [trackIds[i], `CA Track ${runId}-${i}`, `jdtunes-audio/freqdom/${trackIds[i]}.mp3`,
         `jdtunes-images/freqdom/${trackIds[i]}.jpg`, 60, 100, siteAId],
      );
    }
    await query(
      `INSERT INTO tracks (id, title, audio_path, image_path, duration_seconds, file_size_bytes, site_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [kluvTrackId, `CA Kluv Track ${runId}`, `jdtunes-audio/kluv/${kluvTrackId}.mp3`,
       `jdtunes-images/kluv/${kluvTrackId}.jpg`, 60, 100, siteBId],
    );
  });

  afterAll(async () => {
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [createdAlbumIds.length ? createdAlbumIds : [crypto.randomUUID()]]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [[...trackIds, kluvTrackId]]);
    await query('DELETE FROM api_tokens WHERE user_id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await query('DELETE FROM profiles WHERE id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await closePool();
  });

  it('rejects unauthenticated and non-admin callers, and unknown sites', async () => {
    expect((await listAlbums(apiReq('/albums'))).status).toBe(401);
    expect((await listAlbums(apiReq('/albums', { headers: bearer(listenerToken) }))).status).toBe(403);
    const unknown = await listAlbums(apiReq('/albums', { headers: bearer(adminToken) }, 'no-such-site'));
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ ok: false, error: 'Unknown site.' });
    // Bad bearer never falls back to cookie/default auth.
    expect((await listAlbums(apiReq('/albums', { headers: bearer('jdt_deadbeef') }))).status).toBe(401);
  });

  it('creates an album (201) with slug, position and site scope', async () => {
    const res = await createAlbum(jsonReq('/albums', 'POST', { title: `CA Album ${runId} One` }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.album.title).toBe(`CA Album ${runId} One`);
    expect(body.album.slug).toBeTruthy();
    expect(typeof body.album.position).toBe('number');
    expect(body.album.tracks).toEqual([]);
    createdAlbumIds.push(body.album.id);
    const row = await query<{ site_id: string }>('SELECT site_id FROM albums WHERE id=$1', [body.album.id]);
    expect(row.rows[0].site_id).toBe(siteAId);
  });

  it('validates create input: missing title, malformed JSON, unowned cover_path', async () => {
    expect((await createAlbum(jsonReq('/albums', 'POST', { title: '  ' }))).status).toBe(400);
    const badJson = await createAlbum(apiReq('/albums', {
      method: 'POST', headers: { ...bearer(adminToken), 'content-type': 'application/json' }, body: '{nope',
    }));
    expect(badJson.status).toBe(400);
    expect((await createAlbum(jsonReq('/albums', 'POST', { title: `CA ${runId} x`, cover_path: `jdtunes-images/kluv/${crypto.randomUUID()}.jpg` }))).status).toBe(400);
    expect((await createAlbum(jsonReq('/albums', 'POST', { title: `CA ${runId} y`, cover_path: 'jdtunes-images/../secret.jpg' }))).status).toBe(400);
  });

  it('accepts a site-owned cover_path on create', async () => {
    const cover = `jdtunes-images/freqdom/${crypto.randomUUID()}.png`;
    const res = await createAlbum(jsonReq('/albums', 'POST', { title: `CA Album ${runId} Cover`, cover_path: cover }));
    expect(res.status).toBe(201);
    const body = await res.json();
    createdAlbumIds.push(body.album.id);
    expect(body.album.cover_path).toBe(cover);
  });

  it('lists albums for the scoped site only, with track counts', async () => {
    const idA = await makeAlbum(`CA Album ${runId} ListA`);
    const idB = await makeAlbum(`CA Album ${runId} ListB`, KLUV);
    const resA = await listAlbums(apiReq('/albums', { headers: bearer(adminToken) }));
    const bodyA = await resA.json();
    expect(bodyA.site).toBe(FREQDOM);
    const found = bodyA.albums.find((a: { id: string }) => a.id === idA);
    expect(found).toBeDefined();
    expect(found.track_count).toBe(0);
    expect(bodyA.albums.some((a: { id: string }) => a.id === idB)).toBe(false);
    const resB = await listAlbums(apiReq('/albums', { headers: bearer(adminToken) }, KLUV));
    const bodyB = await resB.json();
    expect(bodyB.site).toBe(KLUV);
    expect(bodyB.albums.some((a: { id: string }) => a.id === idB)).toBe(true);
    expect(bodyB.albums.some((a: { id: string }) => a.id === idA)).toBe(false);
  });

  it('PATCH edits the title; rejects empty patches, empty titles, bad IDs and cross-site IDs', async () => {
    const id = await makeAlbum(`CA Album ${runId} Patch`);
    const patched = await patchAlbum(jsonReq(`/albums/${id}`, 'PATCH', { title: `CA Album ${runId} Patched` }), ctx(id));
    expect(patched.status).toBe(200);
    expect((await patched.json()).album.title).toBe(`CA Album ${runId} Patched`);

    expect((await patchAlbum(jsonReq(`/albums/${id}`, 'PATCH', {}), ctx(id))).status).toBe(400);
    expect((await patchAlbum(jsonReq(`/albums/${id}`, 'PATCH', { title: '' }), ctx(id))).status).toBe(400);
    expect((await patchAlbum(jsonReq(`/albums/not-a-uuid`, 'PATCH', { title: 'x' }), ctx('not-a-uuid'))).status).toBe(400);
    expect((await patchAlbum(jsonReq(`/albums/${crypto.randomUUID()}`, 'PATCH', { title: 'x' }), ctx(crypto.randomUUID()))).status).toBe(404);

    const kluvAlbum = await makeAlbum(`CA Album ${runId} KluvPatch`, KLUV);
    const cross = await patchAlbum(jsonReq(`/albums/${kluvAlbum}`, 'PATCH', { title: 'hijack' }), ctx(kluvAlbum));
    expect(cross.status).toBe(404);
    const still = await query<{ title: string }>('SELECT title FROM albums WHERE id=$1', [kluvAlbum]);
    expect(still.rows[0].title).toBe(`CA Album ${runId} KluvPatch`);
  });

  it('GET detail returns 404 for missing and cross-site albums, 400 for malformed IDs', async () => {
    const kluvAlbum = await makeAlbum(`CA Album ${runId} KluvDetail`, KLUV);
    expect((await getAlbum(apiReq(`/albums/${crypto.randomUUID()}`, { headers: bearer(adminToken) }), ctx(crypto.randomUUID()))).status).toBe(404);
    expect((await getAlbum(apiReq(`/albums/${kluvAlbum}`, { headers: bearer(adminToken) }), ctx(kluvAlbum))).status).toBe(404);
    expect((await getAlbum(apiReq('/albums/nope', { headers: bearer(adminToken) }), ctx('nope'))).status).toBe(400);
    // ...but visible in its own site.
    expect((await getAlbum(apiReq(`/albums/${kluvAlbum}`, { headers: bearer(adminToken) }, KLUV), ctx(kluvAlbum))).status).toBe(200);
  });

  it('PUT tracks assigns membership and preserves the given order', async () => {
    const album = await makeAlbum(`CA Album ${runId} Order`);
    const res = await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: [trackIds[2], trackIds[0]] }), ctx(album));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.album.tracks.map((t: { id: string }) => t.id)).toEqual([trackIds[2], trackIds[0]]);
    const detail = await detailTracks(album);
    expect(detail.tracks.map((t: { id: string }) => t.id)).toEqual([trackIds[2], trackIds[0]]);
  });

  it('PUT tracks dedupes IDs and can clear the album without deleting tracks', async () => {
    const album = await makeAlbum(`CA Album ${runId} Dedupe`);
    await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: [trackIds[0], trackIds[0], trackIds[1]] }), ctx(album));
    let detail = await detailTracks(album);
    expect(detail.tracks.map((t: { id: string }) => t.id)).toEqual([trackIds[0], trackIds[1]]);

    const res = await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: [] }), ctx(album));
    expect(res.status).toBe(200);
    detail = await detailTracks(album);
    expect(detail.tracks).toEqual([]);
    // Tracks survive in the library.
    const rows = await query('SELECT id FROM tracks WHERE id = ANY($1::uuid[])', [trackIds]);
    expect(rows.rows.length).toBe(trackIds.length);
  });

  it('PUT tracks rejects unknown/cross-site/invalid IDs atomically (membership unchanged)', async () => {
    const album = await makeAlbum(`CA Album ${runId} Atomic`);
    await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: [trackIds[0]] }), ctx(album));

    for (const badList of [
      [trackIds[1], crypto.randomUUID()], // unknown track
      [kluvTrackId], // cross-site track
      ['not-a-uuid'], // malformed
    ]) {
      const res = await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: badList }), ctx(album));
      expect(res.status).toBe(400);
      const detail = await detailTracks(album);
      expect(detail.tracks.map((t: { id: string }) => t.id)).toEqual([trackIds[0]]);
    }
    // Non-array payload.
    expect((await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: 'x' }), ctx(album))).status).toBe(400);
    // Cross-site album.
    const kluvAlbum = await makeAlbum(`CA Album ${runId} KluvTracks`, KLUV);
    expect((await putAlbumTracks(jsonReq(`/albums/${kluvAlbum}/tracks`, 'PUT', { track_ids: [] }), ctx(kluvAlbum))).status).toBe(404);
  });

  it('a track can move between albums via the two track lists', async () => {
    const a1 = await makeAlbum(`CA Album ${runId} Move1`);
    const a2 = await makeAlbum(`CA Album ${runId} Move2`);
    await putAlbumTracks(jsonReq(`/albums/${a1}/tracks`, 'PUT', { track_ids: [trackIds[0]] }), ctx(a1));
    await putAlbumTracks(jsonReq(`/albums/${a2}/tracks`, 'PUT', { track_ids: [trackIds[0]] }), ctx(a2));
    await putAlbumTracks(jsonReq(`/albums/${a1}/tracks`, 'PUT', { track_ids: [] }), ctx(a1));
    expect((await detailTracks(a1)).tracks).toEqual([]);
    expect((await detailTracks(a2)).tracks.map((t: { id: string }) => t.id)).toEqual([trackIds[0]]);
  });

  it('DELETE removes the album (and feature rows) but never its tracks; 404 on repeat/cross-site', async () => {
    const album = await makeAlbum(`CA Album ${runId} Delete`);
    await putAlbumTracks(jsonReq(`/albums/${album}/tracks`, 'PUT', { track_ids: [trackIds[0], trackIds[1]] }), ctx(album));
    await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('album', $1, 999, $2)", [album, siteAId]);

    const res = await deleteAlbum(apiReq(`/albums/${album}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(album));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    expect((await query('SELECT 1 FROM albums WHERE id=$1', [album])).rows.length).toBe(0);
    expect((await query('SELECT 1 FROM album_tracks WHERE album_id=$1', [album])).rows.length).toBe(0);
    expect((await query("SELECT 1 FROM homepage_features WHERE feature_type='album' AND ref_id=$1", [album])).rows.length).toBe(0);
    expect((await query('SELECT 1 FROM tracks WHERE id = ANY($1::uuid[])', [[trackIds[0], trackIds[1]]])).rows.length).toBe(2);

    expect((await deleteAlbum(apiReq(`/albums/${album}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(album))).status).toBe(404);
    expect((await deleteAlbum(apiReq('/albums/bad-id', { method: 'DELETE', headers: bearer(adminToken) }), ctx('bad-id'))).status).toBe(400);

    const kluvAlbum = await makeAlbum(`CA Album ${runId} KluvDelete`, KLUV);
    expect((await deleteAlbum(apiReq(`/albums/${kluvAlbum}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(kluvAlbum))).status).toBe(404);
    expect((await query('SELECT 1 FROM albums WHERE id=$1', [kluvAlbum])).rows.length).toBe(1);
  });
});
