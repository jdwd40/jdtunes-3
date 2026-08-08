import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getCurrentUser } from '@/lib/auth';
import { saveFile } from '@/lib/storage';
import { getAdminSite } from '@/lib/site';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024;

/** Admin image upload (artist images, album/playlist covers, track cover replacement). */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ ok: false, error: 'Admin only.' }, { status: 403 });
  }
  const site = await getAdminSite();
  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ ok: false, error: 'Image file is required.' }, { status: 400 });
  }
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return NextResponse.json({ ok: false, error: 'Image must be JPEG, PNG, or WebP.' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: 'Image exceeds the 10MB limit.' }, { status: 400 });
  }
  const ext = file.type === 'image/png' ? '.png' : file.type === 'image/webp' ? '.webp' : '.jpg';
  const objectPath = await saveFile('jdtunes-images', site.slug, `${crypto.randomUUID()}${ext}`, Buffer.from(await file.arrayBuffer()));
  return NextResponse.json({ ok: true, path: objectPath, url: `/api/images?path=${encodeURIComponent(objectPath)}` });
}
