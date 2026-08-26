import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { query } from '@/lib/db';
import { timeBucket } from '@/lib/rate-limit';
import { getActiveSite } from '@/lib/site';
import { denyDelayVectorGuest } from '@/lib/delayvector-guard';

export const dynamic = 'force-dynamic';

/**
 * Play counting with a dedupe window: one counted play per track per client per window.
 * Dedupe hash is one-way (no reversible PII stored). 404s for tracks belonging to another site.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  // DelayVector play counting requires a session; Freqdom/K-LUV stay guest-accessible.
  const denied = await denyDelayVectorGuest();
  if (denied) return denied;
  const { id } = await params;
  const site = await getActiveSite();
  const windowMinutes = parseInt(process.env.PLAY_COUNT_WINDOW_MINUTES || '5', 10);
  const windowMs = windowMinutes * 60_000;

  const track = await query('SELECT id FROM tracks WHERE id = $1 AND site_id = $2', [id, site.id]);
  if (!track.rows[0]) return NextResponse.json({ ok: false }, { status: 404 });

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const bucket = timeBucket(Date.now(), windowMs);
  const hash = crypto.createHash('sha256').update(`${id}:${ip}:${bucket}`).digest('hex');

  const existing = await query('SELECT 1 FROM engagement_events WHERE dedupe_hash = $1 LIMIT 1', [hash]);
  if (existing.rows.length > 0) {
    return NextResponse.json({ ok: true, counted: false });
  }
  await query("INSERT INTO engagement_events (event_type, track_id, dedupe_hash) VALUES ('play', $1, $2)", [id, hash]);
  await query('UPDATE tracks SET play_count = play_count + 1 WHERE id = $1', [id]);
  return NextResponse.json({ ok: true, counted: true });
}
