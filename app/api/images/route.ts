import { NextResponse } from 'next/server';
import { getObjectBuffer, safeObjectPath } from '@/lib/storage';
import { denyDelayVectorGuest } from '@/lib/delayvector-guard';

export const dynamic = 'force-dynamic';

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/** Image serving from the images bucket. Public on Freqdom/K-LUV (equivalent to a public-read Supabase bucket); DelayVector requires a session. */
export async function GET(request: Request) {
  // DelayVector serves no images to guests; Freqdom/K-LUV stay public.
  const denied = await denyDelayVectorGuest();
  if (denied) return denied;
  const path = new URL(request.url).searchParams.get('path') || '';
  const safe = safeObjectPath(path);
  if (!safe || !safe.startsWith('jdtunes-images/')) {
    return new NextResponse('Not found', { status: 404 });
  }
  const buf = await getObjectBuffer(safe);
  if (!buf) return new NextResponse('Not found', { status: 404 });
  const ext = safe.slice(safe.lastIndexOf('.')).toLowerCase();
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
