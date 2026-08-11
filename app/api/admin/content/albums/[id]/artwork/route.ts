import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError } from '@/lib/api-auth';
import { getPublicImageUrl } from '@/lib/storage';
import { setAlbumImage, getAlbumDetail } from '@/lib/content-admin';
import { apiGuard, replaceArtwork, resultResponse, invalidId, isUuid } from '../../../shared';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function handle(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('album');
  try {
    const outcome = await replaceArtwork(request, guard.site, id, setAlbumImage);
    if ('response' in outcome) return outcome.response;
    if (!outcome.ok) return resultResponse(outcome);
    const album = await getAlbumDetail(guard.site.id, id);
    if (album) revalidatePath(`/album/${album.slug}`);
    revalidatePath('/admin/albums');
    revalidatePath('/');
    return NextResponse.json({ ok: true, cover_path: outcome.path, cover_url: getPublicImageUrl(outcome.path || null), album });
  } catch (e) {
    return internalApiError(e);
  }
}

/** PUT/POST /api/admin/content/albums/[id]/artwork — replace the album cover. */
export async function PUT(request: Request, ctx: Ctx) {
  return handle(request, ctx);
}

export async function POST(request: Request, ctx: Ctx) {
  return handle(request, ctx);
}
