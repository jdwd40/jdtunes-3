import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { internalApiError, apiError } from '@/lib/api-auth';
import { saveFile } from '@/lib/storage';
import { IMAGE_MIME, MAX_IMAGE_BYTES, imageExtFor } from '@/lib/track-upload';
import { apiGuard } from '../shared';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/content/images — upload an image (JPEG/PNG/WebP, ≤10MB) for later use
 * as an album/playlist/track cover. Returns the storage object path (scoped to the site
 * folder) plus its public URL; pass the path as image_path/cover_path to other endpoints.
 */
export async function POST(request: Request) {
  const guard = await apiGuard(request);
  if ('response' in guard) return guard.response;
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size <= 0) {
      return apiError(400, 'Image file is required.');
    }
    if (!IMAGE_MIME.test(file.type)) {
      return apiError(400, 'Image must be JPEG, PNG, or WebP.');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return apiError(400, 'Image exceeds the 10MB limit.');
    }
    const objectPath = await saveFile(
      'jdtunes-images',
      guard.site.slug,
      `${crypto.randomUUID()}${imageExtFor(file.type)}`,
      Buffer.from(await file.arrayBuffer()),
    );
    return NextResponse.json({ ok: true, path: objectPath, url: `/api/images?path=${encodeURIComponent(objectPath)}` }, { status: 201 });
  } catch (e) {
    return internalApiError(e);
  }
}
