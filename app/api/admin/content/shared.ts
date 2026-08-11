// Shared plumbing for the content management API routes (issue #5). Colocated here
// (not a route.ts, so Next does not route it) to keep every handler's auth, site
// scoping, body parsing and error mapping identical.
import { NextResponse } from 'next/server';
import { requireApiAdmin, resolveApiSite, apiError } from '@/lib/api-auth';
import { UUID_RE, type ContentResult } from '@/lib/content-admin';
import { saveFile, deleteObject } from '@/lib/storage';
import { IMAGE_MIME, MAX_IMAGE_BYTES, imageExtFor } from '@/lib/track-upload';
import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/auth';
import type { Site } from '@/lib/types';

/** Auth + site scope in one step: 401/403 from requireApiAdmin, 400 for an unknown ?site=. */
export async function apiGuard(request: Request): Promise<{ user: SessionUser; site: Site } | { response: NextResponse }> {
  const auth = await requireApiAdmin(request);
  if ('response' in auth) return auth;
  const siteRes = await resolveApiSite(request);
  if ('response' in siteRes) return siteRes;
  return { user: auth.user, site: siteRes.site };
}

/** Parse a JSON object body; null on malformed JSON, arrays or primitives. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function invalidId(resource: string): NextResponse {
  return apiError(400, `Invalid ${resource} ID.`);
}

export function isUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/**
 * Map a ContentResult onto a consistent JSON response: a missing resource ("Track not
 * found." etc.) becomes 404, other validation failures 400. Note the anchored pattern —
 * collection-validation messages like "One or more tracks were not found in this site."
 * are 400s (the resource exists; its member list is invalid). Error strings come from
 * lib/content-admin and never contain SQL, filesystem paths or credentials.
 */
export function resultResponse(res: ContentResult, okExtra: Record<string, unknown> = {}, okStatus = 200): NextResponse {
  if (res.ok) return NextResponse.json({ ok: true, ...okExtra }, { status: okStatus });
  return apiError(/^[a-z]+ not found/i.test(res.error) ? 404 : 400, res.error);
}

export type ArtworkOutcome = (ContentResult & { path?: string; fresh?: boolean }) | { response: NextResponse };

/**
 * Shared artwork-replacement flow for albums and tracks. Accepts either
 *   - multipart form with a `file` image (JPEG/PNG/WebP, ≤10MB): stored first, then
 *     associated; if the association fails the fresh upload is deleted, and
 *   - JSON { image_path }: an already-uploaded image owned by this site.
 * The association step (setTrackImage/setAlbumImage) applies the DB-first ordering and
 * unreferenced-cleanup guarantees from lib/content-admin.
 */
export async function replaceArtwork(
  request: Request,
  site: Site,
  id: string,
  setImage: (site: Site, id: string, imagePath: string) => Promise<ContentResult>,
): Promise<ArtworkOutcome> {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size <= 0) return { response: apiError(400, 'Image file is required.') };
    if (!IMAGE_MIME.test(file.type)) return { response: apiError(400, 'Image must be JPEG, PNG, or WebP.') };
    if (file.size > MAX_IMAGE_BYTES) return { response: apiError(400, 'Image exceeds the 10MB limit.') };
    const objectPath = await saveFile(
      'jdtunes-images',
      site.slug,
      `${crypto.randomUUID()}${imageExtFor(file.type)}`,
      Buffer.from(await file.arrayBuffer()),
    );
    const res = await setImage(site, id, objectPath);
    if (!res.ok) {
      await deleteObject(objectPath);
      return res;
    }
    return { ...res, path: objectPath, fresh: true };
  }
  const body = await readJsonObject(request);
  if (!body) return { response: apiError(400, 'Invalid JSON body.') };
  if (typeof body.image_path !== 'string' || !body.image_path.trim()) {
    return { response: apiError(400, 'image_path is required.') };
  }
  const res = await setImage(site, id, body.image_path.trim());
  if (!res.ok) return res;
  return { ...res, path: body.image_path.trim(), fresh: false };
}
