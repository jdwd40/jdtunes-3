import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';

// Issue #4 failure semantics: when the DB update behind an artwork replacement fails,
// the existing (working) artwork must survive and the freshly uploaded object must be
// cleaned up. The database is mocked so UPDATE statements throw on demand.

const mockState = vi.hoisted(() => ({
  deletedObjects: [] as string[],
  failUpdates: false,
  // Simulated rows the mocked SELECTs serve.
  trackImage: 'jdtunes-images/freqdom/working-track.jpg' as string | null,
  albumCover: 'jdtunes-images/freqdom/working-album.jpg' as string | null,
}));

vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));
vi.mock('@/lib/auth', () => ({
  requireAdmin: async () => ({ id: crypto.randomUUID(), email: 'admin@test.local', role: 'admin' }),
  createInvitation: async () => ({ id: '', token: '' }),
  createProfile: async () => null,
  setPassword: async () => {},
  disableUser: async () => {},
  enableUser: async () => {},
}));
vi.mock('@/lib/site', () => ({
  ADMIN_SITE_COOKIE: 'freqdom_admin_site',
  getAdminSite: async () => ({ id: crypto.randomUUID(), slug: 'freqdom', name: 'Freqdom', domain: null, is_active: true }),
  getSiteBySlug: async () => null,
}));
vi.mock('@/lib/db', () => ({
  query: async (text: string, params?: unknown[]) => {
    const sql = text.trim().toUpperCase();
    if (sql.startsWith('UPDATE')) {
      if (mockState.failUpdates) throw new Error('simulated DB failure');
      return { rows: [], rowCount: 1 };
    }
    // Reference-check SELECT (UNION subquery): nothing references the queried path.
    if (sql.includes('UNION ALL')) {
      void params;
      return { rows: [], rowCount: 0 };
    }
    // Ownership SELECTs.
    if (sql.includes('FROM TRACKS')) return { rows: [{ image_path: mockState.trackImage }], rowCount: 1 };
    if (sql.includes('FROM ALBUMS')) return { rows: [{ cover_path: mockState.albumCover, slug: 'album-slug' }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  },
  withTransaction: async (fn: (client: unknown) => Promise<void>) => fn({ query: async () => ({ rows: [] }) }),
  closePool: async () => {},
}));
vi.mock('@/lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage')>();
  return {
    ...actual,
    objectExists: async () => true,
    deleteObject: async (objectPath: string) => {
      mockState.deletedObjects.push(objectPath);
    },
  };
});

import { setTrackImageAction, setAlbumImageAction } from '@/app/actions/admin';

const TRACK_ID = crypto.randomUUID();
const ALBUM_ID = crypto.randomUUID();

describe('artwork replacement failure handling (issue #4)', () => {
  beforeEach(() => {
    mockState.deletedObjects.length = 0;
    mockState.failUpdates = false;
  });

  it('a failed track replacement preserves the working cover and removes the new upload', async () => {
    mockState.failUpdates = true;
    const newPath = `jdtunes-images/freqdom/${crypto.randomUUID()}.jpg`;
    const res = await setTrackImageAction(TRACK_ID, newPath);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/try again/i);
    // Old artwork was never deleted; only the orphaned new upload was cleaned up.
    expect(mockState.deletedObjects).toEqual([newPath]);
    expect(mockState.deletedObjects).not.toContain('jdtunes-images/freqdom/working-track.jpg');
  });

  it('a failed album replacement preserves the working cover and removes the new upload', async () => {
    mockState.failUpdates = true;
    const newPath = `jdtunes-images/freqdom/${crypto.randomUUID()}.png`;
    const res = await setAlbumImageAction(ALBUM_ID, newPath);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/try again/i);
    expect(mockState.deletedObjects).toEqual([newPath]);
    expect(mockState.deletedObjects).not.toContain('jdtunes-images/freqdom/working-album.jpg');
  });

  it('a successful replacement deletes the old object only after the update', async () => {
    const newPath = `jdtunes-images/freqdom/${crypto.randomUUID()}.jpg`;
    expect(await setTrackImageAction(TRACK_ID, newPath)).toEqual({ ok: true });
    expect(mockState.deletedObjects).toEqual(['jdtunes-images/freqdom/working-track.jpg']);
  });
});
