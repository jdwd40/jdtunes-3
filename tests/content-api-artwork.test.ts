import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import crypto from 'crypto';

const mockState = vi.hoisted(() => ({
  saved: [] as string[],
  deleted: [] as string[],
  existing: new Set<string>(),
}));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }) }));
vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>();
  return {
    ...actual,
    saveFile: async (bucket: string, site: string, filename: string) => {
      const path = `${bucket}/${site}/${filename}`;
      mockState.saved.push(path);
      mockState.existing.add(path);
      return path;
    },
    deleteObject: async (path: string) => mockState.deleted.push(path),
    objectExists: async (path: string) => mockState.existing.has(path),
  };
});

import { query, closePool } from '@/lib/db';
import { createApiToken } from '@/lib/api-auth';
import { PUT as replaceAlbumArtwork } from '@/app/api/admin/content/albums/[id]/artwork/route';
import { PUT as replaceTrackArtwork } from '@/app/api/admin/content/tracks/[id]/artwork/route';

const runId = crypto.randomUUID().slice(0, 8);
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const image = (name = 'cover.jpg', type = 'image/jpeg') => new File([new Uint8Array([1, 2, 3])], name, { type });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

let token: string;
let freqdomId: string;
let kluvId: string;
let albumId: string;
let kluvAlbumId: string;
let trackId: string;
let kluvTrackId: string;

const request = (path: string, init: RequestInit = {}, site = 'freqdom') =>
  new Request(`http://localhost/api/admin/content${path}?site=${site}`, init);

const multipart = (path: string, file: File, site = 'freqdom') => {
  const form = new FormData();
  form.set('file', file);
  return request(path, { method: 'PUT', headers: bearer(token), body: form }, site);
};

const jsonPath = (path: string, imagePath: string, site = 'freqdom') => request(path, {
  method: 'PUT', headers: { ...bearer(token), 'content-type': 'application/json' }, body: JSON.stringify({ image_path: imagePath }),
}, site);

describe('content API artwork replacement', () => {
  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((row) => [row.slug, row.id]));
    freqdomId = bySlug.get('freqdom')!;
    kluvId = bySlug.get('kluv')!;
    const admin = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [`artwork-admin-${runId}@test.local`, 'admin']);
    token = (await createApiToken(admin.rows[0].id, `artwork-${runId}`)).token;
    albumId = crypto.randomUUID();
    kluvAlbumId = crypto.randomUUID();
    trackId = crypto.randomUUID();
    kluvTrackId = crypto.randomUUID();
    await query('INSERT INTO albums (id,title,slug,position,site_id,cover_path) VALUES ($1,$2,$3,1,$4,$5),($6,$7,$8,1,$9,$10)', [
      albumId, `Artwork Album ${runId}`, `artwork-${runId}`, freqdomId, `jdtunes-images/freqdom/old-${runId}.jpg`,
      kluvAlbumId, `Kluv Artwork ${runId}`, `kluv-artwork-${runId}`, kluvId, `jdtunes-images/kluv/old-${runId}.jpg`,
    ]);
    await query('INSERT INTO tracks (id,title,audio_path,image_path,duration_seconds,file_size_bytes,site_id) VALUES ($1,$2,$3,$4,1,1,$5),($6,$7,$8,$9,1,1,$10)', [
      trackId, `Artwork Track ${runId}`, `jdtunes-audio/freqdom/${trackId}.mp3`, `jdtunes-images/freqdom/stale-${runId}.jpg`, freqdomId,
      kluvTrackId, `Kluv Track ${runId}`, `jdtunes-audio/kluv/${kluvTrackId}.mp3`, `jdtunes-images/kluv/old-${runId}.jpg`, kluvId,
    ]);
  });

  beforeEach(() => {
    mockState.saved.length = 0;
    mockState.deleted.length = 0;
    mockState.existing.clear();
    mockState.existing.add(`jdtunes-images/freqdom/old-${runId}.jpg`);
  });

  afterAll(async () => {
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [[albumId, kluvAlbumId]]);
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [[trackId, kluvTrackId]]);
    const admin = await query<{ id: string }>('SELECT id FROM profiles WHERE email=$1', [`artwork-admin-${runId}@test.local`]);
    await query('DELETE FROM api_tokens WHERE user_id=$1', [admin.rows[0]?.id]);
    await query('DELETE FROM profiles WHERE id=$1', [admin.rows[0]?.id]);
    await closePool();
  });

  it('uploads album artwork, returns path and URL, and safely removes the old unreferenced image', async () => {
    const res = await replaceAlbumArtwork(multipart(`/albums/${albumId}/artwork`, image('album.png', 'image/png')), ctx(albumId));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.cover_path).toMatch(/^jdtunes-images\/freqdom\/.*\.png$/);
    expect(body.cover_url).toBe(`/api/images?path=${encodeURIComponent(body.cover_path)}`);
    expect(mockState.deleted).toEqual([`jdtunes-images/freqdom/old-${runId}.jpg`]);
  });

  it('rejects cross-site albums and invalid image types', async () => {
    expect((await replaceAlbumArtwork(multipart(`/albums/${kluvAlbumId}/artwork`, image()), ctx(kluvAlbumId))).status).toBe(404);
    const bad = await replaceAlbumArtwork(multipart(`/albums/${albumId}/artwork`, image('cover.gif', 'image/gif')), ctx(albumId));
    expect(bad.status).toBe(400);
  });

  it('rejects a stale reusable path instead of storing it', async () => {
    const stale = `jdtunes-images/freqdom/missing-${runId}.jpg`;
    const res = await replaceAlbumArtwork(jsonPath(`/albums/${albumId}/artwork`, stale), ctx(albumId));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/image path/i);
  });

  it('replaces stale track artwork with an accessible fresh object and preserves site isolation', async () => {
    const res = await replaceTrackArtwork(multipart(`/tracks/${trackId}/artwork`, image('track.webp', 'image/webp')), ctx(trackId));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.image_path).toMatch(/^jdtunes-images\/freqdom\/.*\.webp$/);
    expect(body.image_url).toBe(`/api/images?path=${encodeURIComponent(body.image_path)}`);
    expect(mockState.existing.has(body.image_path)).toBe(true);
    expect((await replaceTrackArtwork(multipart(`/tracks/${kluvTrackId}/artwork`, image()), ctx(kluvTrackId))).status).toBe(404);
  });
});
