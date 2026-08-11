import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import crypto from 'crypto';

// Issue #5: track upload endpoint (POST /api/admin/content/tracks). Validation and the
// success path run against the real test database; the MP3 parser, metadata extraction
// and storage writes are mocked (see docs/content-api.md "Test boundary"). Generated
// rows are cleaned up in afterAll.

const mockState = vi.hoisted(() => ({
  savedFiles: [] as { path: string; bytes: number }[],
  deletedObjects: [] as string[],
  metadata: {} as { title?: string; artist?: string; album?: string; duration_seconds?: number; track_number?: number },
  picture: null as null | { data: Uint8Array; format: string },
}));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));
vi.mock('music-metadata', () => ({
  parseBuffer: async () => ({
    common: { picture: mockState.picture ? [mockState.picture] : undefined },
    format: {},
  }),
}));
vi.mock('@/lib/metadata', () => ({
  extractMp3Metadata: async () => mockState.metadata,
  sanitizeFilename: (n: string) => n,
  generateObjectPath: (bucket: string, id: string, ext: string) => `${bucket}/${id}${ext}`,
}));
vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>();
  return {
    ...actual,
    saveFile: async (bucket: string, siteSlug: string, filename: string, buffer: Buffer) => {
      const p = `${bucket}/${siteSlug}/${filename}`;
      mockState.savedFiles.push({ path: p, bytes: buffer.length });
      return p;
    },
    deleteObject: async (objectPath: string) => {
      mockState.deletedObjects.push(objectPath);
    },
    objectExists: async () => true,
    getPublicImageUrl: (objectPath: string | null) => (objectPath ? `/mock-images/${objectPath}` : null),
  };
});

import { query, closePool } from '@/lib/db';
import { createApiToken } from '@/lib/api-auth';
import { POST as uploadTrack } from '@/app/api/admin/content/tracks/route';

const runId = crypto.randomUUID().slice(0, 8);

let adminId: string;
let listenerId: string;
let adminToken: string;
let listenerToken: string;
let siteAId: string;
let siteBId: string;
const albumNoCover = crypto.randomUUID(); // freqdom, no cover
const albumKluv = crypto.randomUUID();
const createdTrackIds: string[] = [];

const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

const mp3 = (name = 'song.mp3', bytes = 4096) => new File([new Uint8Array(bytes)], name, { type: 'audio/mpeg' });
const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], 'cover.jpg', { type: 'image/jpeg' });

function form(fields: Record<string, string | File>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

const uploadReq = (f: FormData, token = adminToken, site = 'freqdom') =>
  new Request(`http://localhost/api/admin/content/tracks?site=${site}`, {
    method: 'POST',
    headers: bearer(token),
    body: f,
  });

async function upload(f: FormData, token = adminToken, site = 'freqdom') {
  const res = await uploadTrack(uploadReq(f, token, site));
  const body = await res.json();
  if (body.trackId) createdTrackIds.push(body.trackId);
  return { status: res.status, body };
}

describe('content API track upload (issue #5)', () => {
  beforeAll(async () => {
    const sites = await query<{ id: string; slug: string }>("SELECT id, slug FROM sites WHERE slug IN ('freqdom','kluv')");
    const bySlug = new Map(sites.rows.map((r) => [r.slug, r.id]));
    siteAId = bySlug.get('freqdom')!;
    siteBId = bySlug.get('kluv')!;
    if (!siteAId || !siteBId) throw new Error('freqdom/kluv sites not found — run the multisite migration first.');

    const a = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-upload-admin-${runId}@test.local`, 'admin',
    ]);
    adminId = a.rows[0].id;
    const l = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-upload-listener-${runId}@test.local`, 'listener',
    ]);
    listenerId = l.rows[0].id;
    adminToken = (await createApiToken(adminId, `ca-upload-${runId}`)).token;
    listenerToken = (await createApiToken(listenerId, `ca-upload-l-${runId}`)).token;

    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [
      albumNoCover, `CA Upload Album ${runId}`, `ca-upload-album-${runId}`, 950, siteAId,
    ]);
    await query('INSERT INTO albums (id, title, slug, position, site_id) VALUES ($1,$2,$3,$4,$5)', [
      albumKluv, `CA Upload Kluv ${runId}`, `ca-upload-kluv-${runId}`, 950, siteBId,
    ]);
  });

  beforeEach(() => {
    mockState.savedFiles.length = 0;
    mockState.deletedObjects.length = 0;
    mockState.metadata = {};
    mockState.picture = null;
  });

  afterAll(async () => {
    await query('DELETE FROM tracks WHERE id = ANY($1::uuid[])', [createdTrackIds.length ? createdTrackIds : [crypto.randomUUID()]]);
    await query('DELETE FROM albums WHERE id = ANY($1::uuid[])', [[albumNoCover, albumKluv]]);
    await query(`DELETE FROM artists WHERE name LIKE 'CA Upload %${runId}' OR name LIKE 'Meta Artist %${runId}'`, []);
    await query('DELETE FROM api_tokens WHERE user_id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await query('DELETE FROM profiles WHERE id = ANY($1::uuid[])', [[adminId, listenerId]]);
    await closePool();
  });

  it('requires an admin bearer token', async () => {
    expect((await uploadTrack(uploadReq(form({ file: mp3(), cover: jpeg() }), ''))).status).toBe(401);
    expect((await upload(form({ file: mp3(), cover: jpeg() }), listenerToken)).status).toBe(403);
  });

  it('rejects a non-multipart body with 400', async () => {
    const res = await uploadTrack(new Request('http://localhost/api/admin/content/tracks?site=freqdom', {
      method: 'POST',
      headers: { ...bearer(adminToken), 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'x' }),
    }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: 'Expected multipart form data.' });
  });

  it('validates the file: required, MP3 only, non-empty, ≤50MB', async () => {
    expect((await upload(form({ cover: jpeg() }))).body.error).toBe('MP3 file is required.');
    expect((await upload(form({ file: new File([new Uint8Array(10)], 'song.wav', { type: 'audio/wav' }), cover: jpeg() }))).body.error)
      .toBe('Only MP3 files are supported.');
    expect((await upload(form({ file: mp3('empty.mp3', 0), cover: jpeg() }))).body.error).toBe('Empty file.');
    const big = new File([new Uint8Array(50 * 1024 * 1024 + 1)], 'big.mp3', { type: 'audio/mpeg' });
    expect((await upload(form({ file: big, cover: jpeg() }))).body.error).toBe('File exceeds the 50MB limit.');
    // Nothing was stored for any of these.
    expect(mockState.savedFiles).toEqual([]);
  });

  it('validates metadata fields: youtube_id, artists, cover type, album_id, cover_path', async () => {
    const base = () => ({ file: mp3(), cover: jpeg(), artists: `CA Upload A ${runId}` });
    expect((await upload(form({ ...base(), youtube_id: 'bad' }))).body.error)
      .toBe('Invalid YouTube video ID (11 chars expected).');
    // No artists anywhere (form or MP3 tags).
    const noArtist = await upload(form({ file: mp3('no-artist.mp3'), cover: jpeg() }));
    expect(noArtist.body.error).toBe('At least one artist is required.');
    // Wrong cover type.
    const badCover = await upload(form({ file: mp3(), cover: new File([new Uint8Array(10)], 'c.gif', { type: 'image/gif' }), artists: `CA Upload A ${runId}` }));
    expect(badCover.body.error).toBe('Cover must be a JPEG, PNG, or WebP image.');
    // Malformed album_id is a clean 400, not a database cast failure (500).
    const badAlbum = await upload(form({ ...base(), album_id: 'not-a-uuid' }));
    expect(badAlbum.status).toBe(400);
    expect(badAlbum.body.error).toBe('Album not found.');
    // cover_path must be a site-owned image path.
    const foreignCover = await upload(form({ ...base(), cover_path: `jdtunes-images/kluv/${crypto.randomUUID()}.jpg` }));
    expect(foreignCover.status).toBe(400);
    expect(foreignCover.body.error).toBe('Invalid image path.');
    expect(mockState.savedFiles).toEqual([]);
  });

  it('requires some cover source when the MP3 has no embedded art', async () => {
    const res = await upload(form({ file: mp3(), artists: `CA Upload A ${runId}` }));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/cover image is required/i);
  });

  it('rejects an album_id owned by another site', async () => {
    const res = await upload(form({ file: mp3(), cover: jpeg(), artists: `CA Upload A ${runId}`, album_id: albumKluv }));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Album not found.');
  });

  it('uploads a track end-to-end: storage layout, DB row, artists, 201 + detail', async () => {
    const res = await upload(form({
      file: mp3('my-song.mp3'),
      cover: jpeg(),
      title: `CA Upload Title ${runId}`,
      artists: `CA Upload One ${runId}, CA Upload Two ${runId}`,
      genre: 'ambient',
      youtube_id: 'dQw4w9WgXcQ',
    }));
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    const trackId = res.body.trackId as string;
    expect(res.body.track.title).toBe(`CA Upload Title ${runId}`);
    expect(res.body.track.artists.map((a: { name: string }) => a.name)).toEqual([`CA Upload One ${runId}`, `CA Upload Two ${runId}`]);

    // Storage: audio + cover under the site folder, named by track id.
    expect(mockState.savedFiles.map((s) => s.path).sort()).toEqual([
      `jdtunes-audio/freqdom/${trackId}.mp3`,
      `jdtunes-images/freqdom/${trackId}.jpg`,
    ]);
    const row = (await query<Record<string, unknown>>('SELECT * FROM tracks WHERE id=$1', [trackId])).rows[0];
    expect(row).toMatchObject({
      title: `CA Upload Title ${runId}`,
      audio_path: `jdtunes-audio/freqdom/${trackId}.mp3`,
      image_path: `jdtunes-images/freqdom/${trackId}.jpg`,
      genre: 'ambient',
      youtube_id: 'dQw4w9WgXcQ',
    });
    expect(row.site_id).toBe(siteAId);
    const ta = await query('SELECT COUNT(*)::int AS n FROM track_artists WHERE track_id=$1', [trackId]);
    expect(ta.rows[0].n).toBe(2);
  });

  it('falls back to embedded MP3 art and tag-derived title/artist', async () => {
    mockState.picture = { data: new Uint8Array([9, 9, 9]), format: 'image/png' };
    mockState.metadata = { title: `Meta Title ${runId}`, artist: `Meta Artist ${runId}`, duration_seconds: 123 };
    const res = await upload(form({ file: mp3('tagged.mp3') }));
    expect(res.status).toBe(201);
    expect(res.body.track.title).toBe(`Meta Title ${runId}`);
    expect(res.body.track.artists.map((a: { name: string }) => a.name)).toEqual([`Meta Artist ${runId}`]);
    expect(res.body.extracted).toMatchObject({ title: `Meta Title ${runId}`, duration_seconds: 123 });
    const row = (await query<Record<string, unknown>>('SELECT image_path, duration_seconds FROM tracks WHERE id=$1', [res.body.trackId])).rows[0];
    expect(row.image_path).toBe(`jdtunes-images/freqdom/${res.body.trackId}.png`);
    expect(row.duration_seconds).toBe(123);
  });

  it('appends to an album and promotes fresh track art to a coverless album', async () => {
    const res = await upload(form({
      file: mp3(),
      cover: jpeg(),
      artists: `CA Upload A ${runId}`,
      album_id: albumNoCover,
    }));
    expect(res.status).toBe(201);
    const membership = await query<{ position: number }>('SELECT position FROM album_tracks WHERE album_id=$1 AND track_id=$2', [albumNoCover, res.body.trackId]);
    expect(membership.rows.length).toBe(1);
    const album = (await query<{ cover_path: string | null }>('SELECT cover_path FROM albums WHERE id=$1', [albumNoCover])).rows[0];
    expect(album.cover_path).toBe(`jdtunes-images/freqdom/${res.body.trackId}.jpg`);
  });

  it('reuses a site-owned cover_path without storing a new image', async () => {
    const existing = `jdtunes-images/freqdom/existing-${runId}.jpg`;
    const res = await upload(form({ file: mp3(), artists: `CA Upload A ${runId}`, cover_path: existing }));
    expect(res.status).toBe(201);
    const row = (await query<{ image_path: string }>('SELECT image_path FROM tracks WHERE id=$1', [res.body.trackId])).rows[0];
    expect(row.image_path).toBe(existing);
    // Only the audio object was stored.
    expect(mockState.savedFiles.map((s) => s.path)).toEqual([`jdtunes-audio/freqdom/${res.body.trackId}.mp3`]);
  });

  it('uses the filename as title when neither form nor tags provide one', async () => {
    const res = await upload(form({ file: mp3('fallback-name.mp3'), cover: jpeg(), artists: `CA Upload A ${runId}` }));
    expect(res.status).toBe(201);
    expect(res.body.track.title).toBe('fallback-name');
  });
});
