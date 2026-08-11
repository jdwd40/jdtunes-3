import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';

// Issue #14: featured-album endpoints of the content management API plus the shared
// persistence helpers. Real test database with generated rows (cleaned up in
// afterAll); cache/headers boundaries mocked. Auth is a real bearer API token; site
// scoping goes through ?site= so no cookie setup is needed.

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

import { query, closePool } from '@/lib/db';
import { createApiToken } from '@/lib/api-auth';
import { getFeaturedAlbumId, setFeaturedAlbum } from '@/lib/content-admin';
import { GET as getFeatured, PUT as putFeatured } from '@/app/api/admin/content/featured-album/route';
import { POST as createAlbum } from '@/app/api/admin/content/albums/route';
import { DELETE as deleteAlbum } from '@/app/api/admin/content/albums/[id]/route';
import type { Site } from '@/lib/types';

const runId = crypto.randomUUID().slice(0, 8);
const FREQDOM = 'freqdom';
const KLUV = 'kluv';

let adminId: string;
let listenerId: string;
let adminToken: string;
let listenerToken: string;
let siteAId: string; // freqdom
let siteBId: string; // kluv
const siteA = () => ({ id: siteAId }) as Site;

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

const apiReq = (path: string, init: RequestInit = {}, site: string | null = FREQDOM) =>
  new Request(`http://localhost/api/admin/content${path}${site ? `?site=${site}` : ''}`, init);

const jsonReq = (path: string, method: string, body: unknown, token = adminToken, site: string | null = FREQDOM) =>
  apiReq(path, { method, headers: { ...bearer(token), 'content-type': 'application/json' }, body: JSON.stringify(body) }, site);

const createdAlbumIds: string[] = [];

async function makeAlbum(title: string, site = FREQDOM): Promise<string> {
  const res = await createAlbum(jsonReq('/albums', 'POST', { title }, adminToken, site));
  expect(res.status).toBe(201);
  const body = await res.json();
  createdAlbumIds.push(body.album.id);
  return body.album.id as string;
}

const getSetting = async (site: string | null = FREQDOM, token = adminToken) => {
  const res = await getFeatured(apiReq('/featured-album', { headers: bearer(token) }, site));
  return res;
};

async function clearBothSites() {
  await query('DELETE FROM site_featured_albums WHERE site_id = ANY($1::uuid[])', [[siteAId, siteBId]]);
}

describe('content API featured album (issue #14)', () => {
  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteAId = bySlug.get(FREQDOM)!;
    siteBId = bySlug.get(KLUV)!;
    if (!siteAId || !siteBId) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    const a = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `fa-admin-${runId}@test.local`, 'admin',
    ]);
    adminId = a.rows[0].id;
    const l = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `fa-listener-${runId}@test.local`, 'listener',
    ]);
    listenerId = l.rows[0].id;
    adminToken = (await createApiToken(adminId, `fa-${runId}`)).token;
    listenerToken = (await createApiToken(listenerId, `fa-l-${runId}`)).token;
    await clearBothSites();
  });

  afterAll(async () => {
    await clearBothSites();
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [createdAlbumIds.length ? createdAlbumIds : [crypto.randomUUID()]]);
    await query('DELETE FROM api_tokens WHERE user_id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await query('DELETE FROM profiles WHERE id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await closePool();
  });

  it('rejects unauthenticated and non-admin callers on both methods, and unknown sites', async () => {
    expect((await getFeatured(apiReq('/featured-album'))).status).toBe(401);
    expect((await putFeatured(apiReq('/featured-album', { method: 'PUT' }))).status).toBe(401);
    expect((await getFeatured(apiReq('/featured-album', { headers: bearer(listenerToken) }))).status).toBe(403);
    expect((await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }, listenerToken))).status).toBe(403);
    const unknown = await getFeatured(apiReq('/featured-album', { headers: bearer(adminToken) }, 'no-such-site'));
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual({ ok: false, error: 'Unknown site.' });
  });

  it('GET returns nulls when unset, for each site independently', async () => {
    for (const site of [FREQDOM, KLUV]) {
      const res = await getSetting(site);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, site, featured_album_id: null, album: null });
    }
  });

  it('PUT sets the featured album and the setting persists across reads', async () => {
    const album = await makeAlbum(`FA Album ${runId} Set`);
    const res = await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: album }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.featured_album_id).toBe(album);
    expect(body.album.id).toBe(album);
    expect(body.album.title).toBe(`FA Album ${runId} Set`);

    // Persisted row, readable through both the API and the shared helper.
    expect(await getFeaturedAlbumId(siteAId)).toBe(album);
    const row = await query('SELECT album_id FROM site_featured_albums WHERE site_id=$1', [siteAId]);
    expect(row.rows[0].album_id).toBe(album);
    const reread = await getSetting();
    expect((await reread.json()).featured_album_id).toBe(album);
  });

  it('PUT changes the selection in place (one row per site)', async () => {
    const first = await makeAlbum(`FA Album ${runId} ChangeA`);
    const second = await makeAlbum(`FA Album ${runId} ChangeB`);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: first }));
    const res = await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: second }));
    expect(res.status).toBe(200);
    expect((await res.json()).featured_album_id).toBe(second);
    expect(await getFeaturedAlbumId(siteAId)).toBe(second);
    const rows = await query('SELECT COUNT(*)::int AS n FROM site_featured_albums WHERE site_id=$1', [siteAId]);
    expect(rows.rows[0].n).toBe(1);
  });

  it('PUT with album_id null clears the setting', async () => {
    const album = await makeAlbum(`FA Album ${runId} Clear`);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: album }));
    expect(await getFeaturedAlbumId(siteAId)).toBe(album);

    const res = await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, featured_album_id: null, album: null });
    expect(await getFeaturedAlbumId(siteAId)).toBeNull();
    // Clearing an already-empty setting is a no-op success.
    expect((await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }))).status).toBe(200);
  });

  it('PUT validates the body: bad JSON, missing key, wrong type, malformed UUID', async () => {
    const album = await makeAlbum(`FA Album ${runId} Valid`);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: album }));

    const badJson = await putFeatured(apiReq('/featured-album', {
      method: 'PUT', headers: { ...bearer(adminToken), 'content-type': 'application/json' }, body: '{nope',
    }));
    expect(badJson.status).toBe(400);
    expect((await putFeatured(jsonReq('/featured-album', 'PUT', {}))).status).toBe(400);
    expect((await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: 42 }))).status).toBe(400);
    expect((await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: 'not-a-uuid' }))).status).toBe(400);

    // Nothing was written by the rejections.
    expect(await getFeaturedAlbumId(siteAId)).toBe(album);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }));
  });

  it('PUT rejects unknown and cross-site album IDs safely (404, no raw SQL, setting unchanged)', async () => {
    const own = await makeAlbum(`FA Album ${runId} Own`);
    const foreign = await makeAlbum(`FA Album ${runId} Foreign`, KLUV);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: own }));

    for (const bad of [crypto.randomUUID(), foreign]) {
      const res = await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: bad }));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: 'Album not found.' });
      expect(await getFeaturedAlbumId(siteAId)).toBe(own);
    }
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }));
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }, adminToken, KLUV));
  });

  it('keeps settings isolated per site: each site points at its own album', async () => {
    const albumA = await makeAlbum(`FA Album ${runId} IsoA`);
    const albumB = await makeAlbum(`FA Album ${runId} IsoB`, KLUV);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: albumA }));
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: albumB }, adminToken, KLUV));

    expect(await getFeaturedAlbumId(siteAId)).toBe(albumA);
    expect(await getFeaturedAlbumId(siteBId)).toBe(albumB);
    const bodyA = await (await getSetting(FREQDOM)).json();
    const bodyB = await (await getSetting(KLUV)).json();
    expect(bodyA.featured_album_id).toBe(albumA);
    expect(bodyB.featured_album_id).toBe(albumB);

    // Changing one site never touches the other.
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }));
    expect(await getFeaturedAlbumId(siteAId)).toBeNull();
    expect(await getFeaturedAlbumId(siteBId)).toBe(albumB);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }, adminToken, KLUV));
  });

  it('is independent from homepage_features: setting it writes neither direction', async () => {
    const album = await makeAlbum(`FA Album ${runId} Indep`);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: album }));
    expect(
      (await query("SELECT 1 FROM homepage_features WHERE feature_type='album' AND ref_id=$1 AND site_id=$2", [album, siteAId])).rows.length,
    ).toBe(0);

    // A homepage feature row for another album does not become the featured setting.
    const other = await makeAlbum(`FA Album ${runId} IndepOther`);
    await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('album', $1, 998, $2)", [other, siteAId]);
    expect(await getFeaturedAlbumId(siteAId)).toBe(album);
    await query("DELETE FROM homepage_features WHERE feature_type='album' AND ref_id=$1", [other]);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: null }));
  });

  it('deleting the featured album clears the setting (no cascade surprises)', async () => {
    const album = await makeAlbum(`FA Album ${runId} Delete`);
    await putFeatured(jsonReq('/featured-album', 'PUT', { album_id: album }));
    expect(await getFeaturedAlbumId(siteAId)).toBe(album);

    const res = await deleteAlbum(apiReq(`/albums/${album}`, { method: 'DELETE', headers: bearer(adminToken) }), ctx(album));
    expect(res.status).toBe(200);

    expect(await getFeaturedAlbumId(siteAId)).toBeNull();
    const body = await (await getSetting()).json();
    expect(body.featured_album_id).toBeNull();
    expect(body.album).toBeNull();
  });

  it('shared helper rejects bad input before any SQL cast', async () => {
    expect(await setFeaturedAlbum(siteA(), 'not-a-uuid')).toEqual({ ok: false, error: 'Album not found.' });
    expect(await setFeaturedAlbum(siteA(), crypto.randomUUID())).toEqual({ ok: false, error: 'Album not found.' });
    expect(await getFeaturedAlbumId(siteAId)).toBeNull();
  });
});
