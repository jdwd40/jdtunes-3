import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import crypto from 'crypto';

// Issue #5 failure semantics: when the database write behind a track upload fails after
// files were stored, the fresh objects are removed (no orphans) while reused/existing
// images are never touched; and unexpected route failures surface a generic, leak-free
// 500. Storage and the MP3 parser are mocked; the DB layer is a passthrough with
// on-demand failure switches.

const mockState = vi.hoisted(() => ({
  savedFiles: [] as { path: string; bytes: number }[],
  deletedObjects: [] as string[],
  failTransactions: false,
  failAlbumListQuery: false,
}));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));
vi.mock('music-metadata', () => ({
  parseBuffer: async () => ({ common: {}, format: {} }),
}));
vi.mock('@/lib/metadata', () => ({
  extractMp3Metadata: async () => ({}),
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
vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();
  return {
    ...actual,
    query: async (text: string, params?: unknown[]) => {
      // Only the album-list SELECT fails on demand; auth/site queries keep working.
      if (mockState.failAlbumListQuery && /track_count/i.test(text)) {
        throw new Error('simulated DB failure — LEAK-MARKER must never reach the client');
      }
      return actual.query(text, params);
    },
    withTransaction: async <T>(fn: (client: unknown) => Promise<T>): Promise<T> => {
      if (mockState.failTransactions) throw new Error('simulated transaction failure — LEAK-MARKER');
      return actual.withTransaction(fn);
    },
  };
});

import { query, closePool } from '@/lib/db';
import { createApiToken } from '@/lib/api-auth';
import { POST as uploadTrack } from '@/app/api/admin/content/tracks/route';
import { GET as listAlbums } from '@/app/api/admin/content/albums/route';

const runId = crypto.randomUUID().slice(0, 8);
const LEAK_MARKER = /LEAK-MARKER|simulated|LEAK/i;

let adminId: string;
let adminToken: string;

const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
const mp3 = () => new File([new Uint8Array(2048)], 'fail-song.mp3', { type: 'audio/mpeg' });
const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 7, 7, 7])], 'cover.jpg', { type: 'image/jpeg' });

function form(fields: Record<string, string | File>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
}

const upload = (f: FormData) =>
  uploadTrack(new Request('http://localhost/api/admin/content/tracks?site=freqdom', {
    method: 'POST', headers: bearer(adminToken), body: f,
  }));

describe('content API upload failure handling (issue #5)', () => {
  beforeAll(async () => {
    const a = await query<{ id: string }>('INSERT INTO profiles (email, role) VALUES ($1, $2) RETURNING id', [
      `ca-fail-admin-${runId}@test.local`, 'admin',
    ]);
    adminId = a.rows[0].id;
    adminToken = (await createApiToken(adminId, `ca-fail-${runId}`)).token;
  });

  beforeEach(() => {
    mockState.savedFiles.length = 0;
    mockState.deletedObjects.length = 0;
    mockState.failTransactions = false;
    mockState.failAlbumListQuery = false;
  });

  afterAll(async () => {
    // Nothing should have been inserted, but clean defensively by title prefix.
    await query(`DELETE FROM tracks WHERE title LIKE 'CA Fail %${runId}'`);
    await query(`DELETE FROM artists WHERE name LIKE 'CA Fail %${runId}'`);
    await query('DELETE FROM api_tokens WHERE user_id=$1', [adminId]);
    await query('DELETE FROM profiles WHERE id=$1', [adminId]);
    await closePool();
  });

  it('a DB failure after storage removes the fresh audio and cover objects', async () => {
    mockState.failTransactions = true;
    const res = await upload(form({ file: mp3(), cover: jpeg(), title: `CA Fail Fresh ${runId}`, artists: `CA Fail A ${runId}` }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ ok: false, error: 'Could not save the track. Please try again.' });
    expect(JSON.stringify(body)).not.toMatch(LEAK_MARKER);

    expect(mockState.savedFiles.length).toBe(2);
    const audio = mockState.savedFiles.find((s) => s.path.startsWith('jdtunes-audio/'))!.path;
    const image = mockState.savedFiles.find((s) => s.path.startsWith('jdtunes-images/'))!.path;
    expect(mockState.deletedObjects).toEqual([audio, image]);

    // No partial row survived.
    const rows = await query(`SELECT 1 FROM tracks WHERE title LIKE 'CA Fail %${runId}'`);
    expect(rows.rows.length).toBe(0);
  });

  it('a DB failure never deletes a reused existing cover image', async () => {
    mockState.failTransactions = true;
    const reused = `jdtunes-images/freqdom/reused-${runId}.jpg`;
    const res = await upload(form({ file: mp3(), artists: `CA Fail A ${runId}`, cover_path: reused, title: `CA Fail Reuse ${runId}` }));
    expect(res.status).toBe(500);
    expect(mockState.deletedObjects.length).toBe(1);
    expect(mockState.deletedObjects[0]).toMatch(/^jdtunes-audio\/freqdom\//);
    expect(mockState.deletedObjects).not.toContain(reused);
  });

  it('an unexpected route failure returns a generic 500 without internals', async () => {
    mockState.failAlbumListQuery = true;
    try {
      const res = await listAlbums(new Request('http://localhost/api/admin/content/albums?site=freqdom', {
        headers: bearer(adminToken),
      }));
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body).toEqual({ ok: false, error: 'Internal server error.' });
      expect(JSON.stringify(body)).not.toMatch(LEAK_MARKER);
      expect(JSON.stringify(body)).not.toMatch(/SELECT|SQL|postgres|pg\b/i);
    } finally {
      mockState.failAlbumListQuery = false;
    }
    // And the endpoint works again once the failure is cleared.
    const ok = await listAlbums(new Request('http://localhost/api/admin/content/albums?site=freqdom', {
      headers: bearer(adminToken),
    }));
    expect(ok.status).toBe(200);
  });
});
