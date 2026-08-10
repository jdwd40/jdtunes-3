import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError } from '@/lib/api-auth';
import { listAlbums, saveAlbum, getAlbumDetail, ownedImagePath } from '@/lib/content-admin';
import { apiGuard, readJsonObject, resultResponse } from '../shared';

export const dynamic = 'force-dynamic';

/** GET /api/admin/content/albums — list albums for the scoped site (admin only). */
export async function GET(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  try {
    const albums = await listAlbums(guard.site.id);
    return NextResponse.json({ ok: true, site: guard.site.slug, albums });
  } catch (e) {
    return internalApiError(e);
  }
}

/** POST /api/admin/content/albums — create an album. JSON: { title, cover_path? }. */
export async function POST(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  try {
    const body = await readJsonObject(request);
    if (!body) return resultResponse({ ok: false, error: 'Invalid JSON body.' });
    const title = typeof body.title === 'string' ? body.title : '';
    let coverPath: string | undefined;
    if (body.cover_path !== undefined && body.cover_path !== null) {
      if (typeof body.cover_path !== 'string') return resultResponse({ ok: false, error: 'Invalid image path.' });
      const owned = ownedImagePath(body.cover_path, guard.site.slug);
      if (!owned) return resultResponse({ ok: false, error: 'Invalid image path.' });
      coverPath = owned;
    }
    const res = await saveAlbum(guard.site, null, { title, cover_path: coverPath });
    if (!res.ok) return resultResponse(res);
    revalidatePath('/admin/albums');
    revalidatePath('/');
    const album = await getAlbumDetail(guard.site.id, res.id!);
    return resultResponse(res, { album }, 201);
  } catch (e) {
    return internalApiError(e);
  }
}
