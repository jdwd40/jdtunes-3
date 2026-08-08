import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import * as mm from 'music-metadata';
import { getCurrentUser } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { saveFile, safeObjectPath } from '@/lib/storage';
import { extractMp3Metadata } from '@/lib/metadata';
import { slugify, uniqueSlug } from '@/lib/slug';
import { getAdminSite } from '@/lib/site';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 50 * 1024 * 1024; // 50MB
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

async function findOrCreateArtist(name: string, siteId: string): Promise<string> {
  const trimmed = name.trim();
  const res = await query<{ id: string }>('SELECT id FROM artists WHERE lower(name) = lower($1) AND site_id = $2', [trimmed, siteId]);
  if (res.rows[0]) return res.rows[0].id;
  const base = slugify(trimmed);
  const slugs = await query<{ slug: string }>('SELECT slug FROM artists WHERE site_id = $1', [siteId]);
  const slug = uniqueSlug(base, slugs.rows.map((r) => r.slug));
  const ins = await query<{ id: string }>('INSERT INTO artists (name, slug, site_id) VALUES ($1,$2,$3) RETURNING id', [trimmed, slug, siteId]);
  return ins.rows[0].id;
}

/**
 * Admin track upload: multipart with `file` (MP3, ≤50MB, required), `cover` (image, optional if
 * the MP3 has embedded artwork) and optional metadata fields. Publishes immediately.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ ok: false, error: 'Admin only.' }, { status: 403 });
  }
  const site = await getAdminSite();

  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: 'MP3 file is required.' }, { status: 400 });
  }
  const isMp3 = file.type === 'audio/mpeg' || /\.mp3$/i.test(file.name);
  if (!isMp3) return NextResponse.json({ ok: false, error: 'Only MP3 files are supported.' }, { status: 400 });
  if (file.size <= 0) return NextResponse.json({ ok: false, error: 'Empty file.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ ok: false, error: 'File exceeds the 50MB limit.' }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());

  // Metadata extraction (suggestions; admin-editable fields override).
  const meta = await extractMp3Metadata(buffer);
  let picture: { data: Uint8Array; format: string } | null = null;
  try {
    const full = await mm.parseBuffer(buffer, { mimeType: 'audio/mpeg' });
    const pic = full.common.picture?.[0];
    if (pic) picture = { data: pic.data, format: pic.format };
  } catch {
    // no embedded picture
  }

  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  };

  const title = str('title') || meta.title || file.name.replace(/\.mp3$/i, '');
  const yt = str('youtube_id');
  if (yt && !YT_ID.test(yt)) {
    return NextResponse.json({ ok: false, error: 'Invalid YouTube video ID (11 chars expected).' }, { status: 400 });
  }

  const artistNames = (str('artists') || meta.artist || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (artistNames.length === 0) {
    return NextResponse.json({ ok: false, error: 'At least one artist is required.' }, { status: 400 });
  }

  const trackId = crypto.randomUUID();

  // Cover priority: explicit upload → embedded MP3 art → shared album cover path → album cover lookup.
  let imagePath: string | null = null;
  let reusedExistingImage = false;
  const cover = form.get('cover');
  const albumId = str('album_id');
  const coverPathField = str('cover_path');
  if (cover instanceof File && cover.size > 0) {
    if (!/^image\/(jpeg|png|webp)$/.test(cover.type)) {
      return NextResponse.json({ ok: false, error: 'Cover must be a JPEG, PNG, or WebP image.' }, { status: 400 });
    }
    const ext = cover.type === 'image/png' ? '.png' : cover.type === 'image/webp' ? '.webp' : '.jpg';
    imagePath = await saveFile('jdtunes-images', site.slug, `${trackId}${ext}`, Buffer.from(await cover.arrayBuffer()));
  } else if (picture) {
    const ext = picture.format.includes('png') ? '.png' : '.jpg';
    imagePath = await saveFile('jdtunes-images', site.slug, `${trackId}${ext}`, Buffer.from(picture.data));
  } else if (coverPathField) {
    const safe = safeObjectPath(coverPathField);
    if (safe && safe.startsWith('jdtunes-images/')) {
      imagePath = safe;
      reusedExistingImage = true;
    }
  } else if (albumId) {
    const albumCover = await query<{ cover_path: string | null }>('SELECT cover_path FROM albums WHERE id=$1 AND site_id=$2', [albumId, site.id]);
    if (albumCover.rows[0]?.cover_path) {
      imagePath = albumCover.rows[0].cover_path;
      reusedExistingImage = true;
    }
  }
  if (!imagePath) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'A cover image is required (upload one, embed artwork in the MP3, or attach the track to an album that already has a cover).',
      },
      { status: 400 },
    );
  }

  if (albumId) {
    const albumOwned = await query('SELECT 1 FROM albums WHERE id=$1 AND site_id=$2', [albumId, site.id]);
    if (!albumOwned.rows[0]) return NextResponse.json({ ok: false, error: 'Album not found.' }, { status: 400 });
  }

  const audioPath = await saveFile('jdtunes-audio', site.slug, `${trackId}.mp3`, buffer);

  try {
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO tracks (id, title, audio_path, image_path, genre, description, lyrics, youtube_id, duration_seconds, file_size_bytes, site_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          trackId,
          title,
          audioPath,
          imagePath,
          str('genre') || null,
          str('description') || null,
          str('lyrics') || null,
          yt,
          meta.duration_seconds || 0,
          buffer.length,
          site.id,
        ],
      );
      for (let i = 0; i < artistNames.length; i++) {
        const artistId = await findOrCreateArtist(artistNames[i], site.id);
        await client.query('INSERT INTO track_artists (track_id, artist_id, position) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [trackId, artistId, i]);
      }
      if (albumId) {
        const pos = await client.query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM album_tracks WHERE album_id=$1', [albumId]);
        await client.query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumId, trackId, pos.rows[0].n]);
        // If the album has no cover yet, promote this track's art (only when we stored a fresh image).
        if (!reusedExistingImage) {
          await client.query(
            'UPDATE albums SET cover_path=$2 WHERE id=$1 AND cover_path IS NULL',
            [albumId, imagePath],
          );
        }
      }
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: `Database error: ${e instanceof Error ? e.message : 'unknown'}` }, { status: 500 });
  }

  return NextResponse.json({ ok: true, trackId, extracted: meta });
}
