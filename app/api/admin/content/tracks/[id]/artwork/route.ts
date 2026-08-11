import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError } from '@/lib/api-auth';
import { getPublicImageUrl } from '@/lib/storage';
import { setTrackImage, getTrackDetail } from '@/lib/content-admin';
import { apiGuard, replaceArtwork, resultResponse, invalidId, isUuid } from '../../../shared';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function handle(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('track');
  try {
    const outcome = await replaceArtwork(request, guard.site, id, setTrackImage);
    if ('response' in outcome) return outcome.response;
    if (!outcome.ok) return resultResponse(outcome);
    revalidatePath(`/track/${id}`);
    revalidatePath('/admin/tracks');
    revalidatePath('/');
    const track = await getTrackDetail(guard.site.id, id);
    return NextResponse.json({ ok: true, image_path: outcome.path, image_url: getPublicImageUrl(outcome.path || null), track });
  } catch (e) {
    return internalApiError(e);
  }
}

/** PUT/POST /api/admin/content/tracks/[id]/artwork — replace the track cover. */
export async function PUT(request: Request, ctx: Ctx) {
  return handle(request, ctx);
}

export async function POST(request: Request, ctx: Ctx) {
  return handle(request, ctx);
}
