import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getObjectBuffer } from '@/lib/storage';
import { sanitizeFilename } from '@/lib/metadata';
import { rateLimit } from '@/lib/rate-limit';
import { getActiveSite } from '@/lib/site';
import { denyDelayVectorGuest } from '@/lib/delayvector-guard';

export const dynamic = 'force-dynamic';

/** Public MP3 download on Freqdom/K-LUV (DelayVector requires a session) with sanitized "Artist - Title.mp3" filename + download counting. 404s for tracks belonging to another site. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // DelayVector downloads require a session; Freqdom/K-LUV stay guest-accessible.
  const denied = await denyDelayVectorGuest();
  if (denied) return denied;
  const { id } = await params;
  const site = await getActiveSite();
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (!rateLimit(`download:${ip}`, 30, 60_000)) {
    return new NextResponse('Rate limited', { status: 429 });
  }

  const res = await query<{ audio_path: string; title: string; artists: string }>(
    `SELECT t.audio_path, t.title, COALESCE(string_agg(a.name, ', ' ORDER BY ta.position), 'Unknown Artist') AS artists
     FROM tracks t
     LEFT JOIN track_artists ta ON ta.track_id = t.id
     LEFT JOIN artists a ON a.id = ta.artist_id
     WHERE t.id = $1 AND t.site_id = $2 GROUP BY t.id`,
    [id, site.id],
  );
  const track = res.rows[0];
  if (!track) return new NextResponse('Not found', { status: 404 });
  const buf = await getObjectBuffer(track.audio_path);
  if (!buf) return new NextResponse('Not found', { status: 404 });

  // Count the download (dedupe one per IP+track per minute to avoid refresh inflation).
  if (rateLimit(`dl-event:${ip}:${id}`, 1, 60_000)) {
    await query(
      `INSERT INTO engagement_events (event_type, track_id) VALUES ('download', $1)`,
      [id],
    );
    await query('UPDATE tracks SET download_count = download_count + 1 WHERE id = $1', [id]);
  }

  const filename = `${sanitizeFilename(`${track.artists} - ${track.title}`)}.mp3`;
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(buf.length),
      'Content-Disposition': `attachment; filename="${filename.replace(/"/g, '')}"`,
      'Cache-Control': 'no-store',
    },
  });
}
