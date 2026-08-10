import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError, apiError } from '@/lib/api-auth';
import { getAlbumDetail, saveAlbum, deleteAlbum, ownedImagePath } from '@/lib/content-admin';
import { apiGuard, readJsonObject, resultResponse, invalidId, isUuid } from '../../shared';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/admin/content/albums/[id] — album detail with ordered tracks. */
export async function GET(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('album');
  try {
    const album = await getAlbumDetail(guard.site.id, id);
    if (!album) return apiError(404, 'Album not found.');
    return NextResponse.json({ ok: true, album });
  } catch (e) {
    return internalApiError(e);
  }
}

/** PATCH /api/admin/content/albums/[id] — edit title and/or cover_path (partial update). */
export async function PATCH(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('album');
  try {
    const body = await readJsonObject(request);
    if (!body) return apiError(400, 'Invalid JSON body.');
    const hasTitle = Object.prototype.hasOwnProperty.call(body, 'title');
    const hasCover = Object.prototype.hasOwnProperty.call(body, 'cover_path');
    if (!hasTitle && !hasCover) return apiError(400, 'No fields to update.');

    const current = await getAlbumDetail(guard.site.id, id);
    if (!current) return apiError(404, 'Album not found.');

    let title = current.title;
    if (hasTitle) {
      if (typeof body.title !== 'string' || !body.title.trim()) return apiError(400, 'Title is required.');
      title = body.title;
    }
    let coverPath: string | undefined;
    if (hasCover && body.cover_path !== null && body.cover_path !== undefined) {
      if (typeof body.cover_path !== 'string') return apiError(400, 'Invalid image path.');
      const owned = ownedImagePath(body.cover_path, guard.site.slug);
      if (!owned) return apiError(400, 'Invalid image path.');
      coverPath = owned;
    }

    const res = await saveAlbum(guard.site, id, { title, cover_path: coverPath });
    if (!res.ok) return resultResponse(res);
    revalidatePath(`/album/${current.slug}`);
    revalidatePath('/admin/albums');
    revalidatePath('/');
    const album = await getAlbumDetail(guard.site.id, id);
    return NextResponse.json({ ok: true, album });
  } catch (e) {
    return internalApiError(e);
  }
}

/** DELETE /api/admin/content/albums/[id] — delete the album; its tracks remain in the library. */
export async function DELETE(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('album');
  try {
    const res = await deleteAlbum(guard.site, id);
    if (!res.ok) return resultResponse(res);
    revalidatePath('/admin/albums');
    revalidatePath('/');
    return NextResponse.json({ ok: true });
  } catch (e) {
    return internalApiError(e);
  }
}
