import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError, apiError } from '@/lib/api-auth';
import { setAlbumTracks, getAlbumDetail } from '@/lib/content-admin';
import { apiGuard, readJsonObject, resultResponse, invalidId, isUuid } from '../../../shared';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/admin/content/albums/[id]/tracks — replace the album's track list with the
 * given ordered IDs. This one operation covers assigning tracks, reassigning them
 * between albums, removing them (omit from the list) and modifying track order.
 * JSON: { track_ids: string[] } — an empty array clears the album; tracks survive.
 */
export async function PUT(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('album');
  try {
    const body = await readJsonObject(request);
    if (!body) return apiError(400, 'Invalid JSON body.');
    if (!Array.isArray(body.track_ids) || (body.track_ids as unknown[]).some((t) => typeof t !== 'string')) {
      return apiError(400, 'track_ids must be an array of track ID strings.');
    }
    const res = await setAlbumTracks(guard.site, id, body.track_ids as string[]);
    if (!res.ok) return resultResponse(res);
    const album = await getAlbumDetail(guard.site.id, id);
    if (album) revalidatePath(`/album/${album.slug}`);
    revalidatePath('/admin/albums');
    revalidatePath('/');
    return NextResponse.json({ ok: true, album });
  } catch (e) {
    return internalApiError(e);
  }
}
