import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getAdminSite } from '@/lib/site';
import { uploadTrackFromFormData } from '@/lib/track-upload';

export const dynamic = 'force-dynamic';

/**
 * Admin track upload: multipart with `file` (MP3, ≤50MB, required), `cover` (image, optional if
 * the MP3 has embedded artwork) and optional metadata fields. Publishes immediately.
 * The pipeline itself is shared with the content API (lib/track-upload.ts, issue #5).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ ok: false, error: 'Admin only.' }, { status: 403 });
  }
  const site = await getAdminSite();
  const outcome = await uploadTrackFromFormData(await request.formData(), site);
  if (!outcome.ok) {
    return NextResponse.json({ ok: false, error: outcome.error }, { status: outcome.status });
  }
  return NextResponse.json({ ok: true, trackId: outcome.trackId, extracted: outcome.extracted });
}
