import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError } from '@/lib/api-auth';
import { getFeaturedAlbumId, setFeaturedAlbum, getAlbumDetail } from '@/lib/content-admin';
import { apiGuard, readJsonObject, resultResponse, invalidId, isUuid } from '../shared';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/content/featured-album — the current per-site featured album
 * (issue #14): `{ featured_album_id, album }`, both null when unset. Admin only.
 */
export async function GET(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  try {
    const featuredAlbumId = await getFeaturedAlbumId(guard.site.id);
    const album = featuredAlbumId ? await getAlbumDetail(guard.site.id, featuredAlbumId) : null;
    return NextResponse.json({ ok: true, site: guard.site.slug, featured_album_id: album ? featuredAlbumId : null, album });
  } catch (e) {
    return internalApiError(e);
  }
}

/**
 * PUT /api/admin/content/featured-album — set, change or clear the featured album.
 * JSON `{ album_id: string | null }`; null clears the setting. The album must be
 * owned by the scoped site (cross-site/unknown IDs are rejected safely).
 */
export async function PUT(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  try {
    const body = await readJsonObject(request);
    if (!body) return resultResponse({ ok: false, error: 'Invalid JSON body.' });
    if (!('album_id' in body)) return resultResponse({ ok: false, error: 'album_id is required.' });
    const albumId = body.album_id;
    if (albumId !== null && typeof albumId !== 'string') {
      return resultResponse({ ok: false, error: 'album_id must be a string or null.' });
    }
    if (typeof albumId === 'string' && !isUuid(albumId)) return invalidId('album');
    const res = await setFeaturedAlbum(guard.site, albumId);
    if (!res.ok) return resultResponse(res);
    revalidatePath('/admin/albums');
    revalidatePath('/');
    const featuredAlbumId = await getFeaturedAlbumId(guard.site.id);
    const album = featuredAlbumId ? await getAlbumDetail(guard.site.id, featuredAlbumId) : null;
    return resultResponse(res, { featured_album_id: album ? featuredAlbumId : null, album });
  } catch (e) {
    return internalApiError(e);
  }
}
