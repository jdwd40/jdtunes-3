import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { internalApiError, apiError } from '@/lib/api-auth';
import {
  getTrackDetail,
  updateTrackMetadata,
  setTrackArtists,
  deleteTrack,
  type TrackMetadataFields,
} from '@/lib/content-admin';
import { apiGuard, readJsonObject, resultResponse, invalidId, isUuid } from '../../shared';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/admin/content/tracks/[id] — track detail with artists and album memberships. */
export async function GET(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('track');
  try {
    const track = await getTrackDetail(guard.site.id, id);
    if (!track) return apiError(404, 'Track not found.');
    return NextResponse.json({ ok: true, track });
  } catch (e) {
    return internalApiError(e);
  }
}

const METADATA_KEYS = ['title', 'genre', 'description', 'lyrics', 'youtube_id'] as const;

/**
 * PATCH /api/admin/content/tracks/[id] — partial metadata edit.
 * JSON: any of title, genre, description, lyrics, youtube_id (null/"" clears the field),
 * plus artists (array of names; artists are found-or-created within the site).
 * Omitted keys are left unchanged.
 */
export async function PATCH(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('track');
  try {
    const body = await readJsonObject(request);
    if (!body) return apiError(400, 'Invalid JSON body.');
    const present = METADATA_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(body, k));
    const hasArtists = Object.prototype.hasOwnProperty.call(body, 'artists');
    if (present.length === 0 && !hasArtists) return apiError(400, 'No fields to update.');
    for (const k of present) {
      const v = body[k];
      if (v !== null && typeof v !== 'string') return apiError(400, `${k} must be a string or null.`);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'title') && (typeof body.title !== 'string' || !body.title.trim())) {
      return apiError(400, 'Title is required.');
    }

    const current = await getTrackDetail(guard.site.id, id);
    if (!current) return apiError(404, 'Track not found.');

    // Validate the artists payload BEFORE writing metadata: a rejected artist list
    // must not leave a half-applied patch behind.
    if (hasArtists) {
      if (!Array.isArray(body.artists) || (body.artists as unknown[]).some((a) => typeof a !== 'string')) {
        return apiError(400, 'artists must be an array of artist name strings.');
      }
    }

    // Merge semantics: keys absent from the body keep their current value; explicit
    // null/"" clears. (updateTrackMetadata writes the value it is given for these keys.)
    const fields: TrackMetadataFields = {
      title: Object.prototype.hasOwnProperty.call(body, 'title') ? (body.title as string) : undefined,
      genre: Object.prototype.hasOwnProperty.call(body, 'genre') ? ((body.genre as string | null) ?? '') : (current.genre ?? ''),
      description: Object.prototype.hasOwnProperty.call(body, 'description')
        ? ((body.description as string | null) ?? '')
        : (current.description ?? ''),
      lyrics: Object.prototype.hasOwnProperty.call(body, 'lyrics') ? ((body.lyrics as string | null) ?? '') : (current.lyrics ?? ''),
      youtube_id: Object.prototype.hasOwnProperty.call(body, 'youtube_id')
        ? ((body.youtube_id as string | null) ?? '')
        : (current.youtube_id ?? ''),
    };
    const res = await updateTrackMetadata(guard.site, id, fields);
    if (!res.ok) return resultResponse(res);

    if (hasArtists) {
      const artistRes = await setTrackArtists(guard.site, id, body.artists as string[]);
      if (!artistRes.ok) return resultResponse(artistRes);
    }

    revalidatePath(`/track/${id}`);
    revalidatePath('/admin/tracks');
    revalidatePath('/');
    const track = await getTrackDetail(guard.site.id, id);
    return NextResponse.json({ ok: true, track });
  } catch (e) {
    return internalApiError(e);
  }
}

/** DELETE /api/admin/content/tracks/[id] — permanently delete the track and its stored objects. */
export async function DELETE(request: Request, ctx: Ctx) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return invalidId('track');
  try {
    const res = await deleteTrack(guard.site, id);
    if (!res.ok) return resultResponse(res);
    revalidatePath('/');
    revalidatePath('/admin/tracks');
    revalidatePath('/admin/featured');
    revalidatePath('/admin/albums');
    return NextResponse.json({ ok: true });
  } catch (e) {
    return internalApiError(e);
  }
}
