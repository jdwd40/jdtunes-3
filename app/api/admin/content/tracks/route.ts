import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError } from '@/lib/api-auth';
import { listTracks, getTrackDetail } from '@/lib/content-admin';
import { uploadTrackFromFormData } from '@/lib/track-upload';
import { apiGuard } from '../shared';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/content/tracks — list tracks for the scoped site (admin only).
 * Query: limit (1–200, default 100), offset (default 0), q (title search).
 */
export async function GET(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  try {
    const url = new URL(request.url);
    const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : undefined;
    const offset = url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : undefined;
    if ((limit !== undefined && Number.isNaN(limit)) || (offset !== undefined && Number.isNaN(offset))) {
      return NextResponse.json({ ok: false, error: 'limit and offset must be numbers.' }, { status: 400 });
    }
    const result = await listTracks(guard.site.id, { limit, offset, search: url.searchParams.get('q') || undefined });
    return NextResponse.json({ ok: true, site: guard.site.slug, ...result });
  } catch (e) {
    return internalApiError(e);
  }
}

/**
 * POST /api/admin/content/tracks — upload a track. Multipart: `file` (MP3, ≤50MB,
 * required), `cover` (JPEG/PNG/WebP image, optional when the MP3 embeds artwork or an
 * album with a cover is attached), plus optional fields: title, artists (comma-separated),
 * genre, description, lyrics, youtube_id, album_id, cover_path. Publishes immediately.
 */
export async function POST(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'Expected multipart form data.' }, { status: 400 });
  }
  try {
    const outcome = await uploadTrackFromFormData(form, guard.site);
    if (!outcome.ok) {
      return NextResponse.json({ ok: false, error: outcome.error }, { status: outcome.status });
    }
    revalidatePath('/admin/tracks');
    revalidatePath('/admin/albums');
    revalidatePath('/');
    const track = await getTrackDetail(guard.site.id, outcome.trackId);
    return NextResponse.json({ ok: true, trackId: outcome.trackId, extracted: outcome.extracted, track }, { status: 201 });
  } catch (e) {
    return internalApiError(e);
  }
}
