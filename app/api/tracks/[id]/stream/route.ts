import { NextResponse } from 'next/server';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { query } from '@/lib/db';
import { absolutePath } from '@/lib/storage';
import { getActiveSite } from '@/lib/site';
import { denyDelayVectorGuest } from '@/lib/delayvector-guard';

export const dynamic = 'force-dynamic';

/** Range-friendly MP3 streaming. Guests allowed on Freqdom/K-LUV (public catalogue per SPEC); DelayVector requires a session. 404s for tracks belonging to another site. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // DelayVector streams require a session; Freqdom/K-LUV stay guest-accessible.
  const denied = await denyDelayVectorGuest();
  if (denied) return denied;
  const { id } = await params;
  const site = await getActiveSite();
  const res = await query<{ audio_path: string }>('SELECT audio_path FROM tracks WHERE id = $1 AND site_id = $2', [id, site.id]);
  const track = res.rows[0];
  if (!track) return new NextResponse('Not found', { status: 404 });
  const full = absolutePath(track.audio_path);
  if (!full || !fs.existsSync(full)) return new NextResponse('Not found', { status: 404 });

  const size = fs.statSync(full).size;
  const range = request.headers.get('range');

  const baseHeaders = {
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
  };

  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (m) {
      let start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? parseInt(m[2], 10) : size - 1;
      if (m[1] === '' && m[2]) {
        // suffix range: last N bytes
        start = Math.max(0, size - parseInt(m[2], 10));
        end = size - 1;
      }
      if (start >= size || start > end) {
        return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
      }
      end = Math.min(end, size - 1);
      const stream = Readable.toWeb(fs.createReadStream(full, { start, end })) as ReadableStream;
      return new Response(stream, {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Content-Length': String(end - start + 1),
        },
      });
    }
  }

  const stream = Readable.toWeb(fs.createReadStream(full)) as ReadableStream;
  return new Response(stream, {
    status: 200,
    headers: { ...baseHeaders, 'Content-Length': String(size) },
  });
}
