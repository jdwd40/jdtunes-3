import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getCurrentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { saveFile } from '@/lib/storage';
import { slugify, uniqueSlug } from '@/lib/slug';
import { getAdminSite } from '@/lib/site';

export const dynamic = 'force-dynamic';

const MAX_COVER_BYTES = 15 * 1024 * 1024;

async function findOrCreateArtist(name: string, siteId: string): Promise<string> {
  const trimmed = name.trim();
  const existing = await query<{ id: string }>('SELECT id FROM artists WHERE lower(name) = lower($1) AND site_id = $2', [trimmed, siteId]);
  if (existing.rows[0]) return existing.rows[0].id;
  const base = slugify(trimmed);
  const slugs = await query<{ slug: string }>('SELECT slug FROM artists WHERE site_id = $1', [siteId]);
  const slug = uniqueSlug(base, slugs.rows.map((r) => r.slug));
  const ins = await query<{ id: string }>('INSERT INTO artists (name, slug, site_id) VALUES ($1,$2,$3) RETURNING id', [trimmed, slug, siteId]);
  return ins.rows[0].id;
}

/**
 * Create an album (and artist if needed) ahead of sequential track uploads.
 * Multipart: artist (required), title (required), cover (optional JPEG/PNG/WebP).
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json({ ok: false, error: 'Admin only.' }, { status: 403 });
  }
  const site = await getAdminSite();

  const form = await request.formData();
  const artistName = typeof form.get('artist') === 'string' ? String(form.get('artist')).trim() : '';
  const title = typeof form.get('title') === 'string' ? String(form.get('title')).trim() : '';
  if (!artistName) return NextResponse.json({ ok: false, error: 'Artist name is required.' }, { status: 400 });
  if (!title) return NextResponse.json({ ok: false, error: 'Album title is required.' }, { status: 400 });

  let coverPath: string | null = null;
  const cover = form.get('cover');
  if (cover instanceof File && cover.size > 0) {
    if (cover.size > MAX_COVER_BYTES) {
      return NextResponse.json({ ok: false, error: 'Cover image exceeds the 15MB limit.' }, { status: 400 });
    }
    if (!/^image\/(jpeg|png|webp)$/.test(cover.type)) {
      return NextResponse.json({ ok: false, error: 'Cover must be a JPEG, PNG, or WebP image.' }, { status: 400 });
    }
    const ext = cover.type === 'image/png' ? '.png' : cover.type === 'image/webp' ? '.webp' : '.jpg';
    coverPath = await saveFile('jdtunes-images', site.slug, `album-${crypto.randomUUID()}${ext}`, Buffer.from(await cover.arrayBuffer()));
  }

  try {
    const artistId = await findOrCreateArtist(artistName, site.id);
    const base = slugify(title);
    const taken = await query<{ slug: string }>('SELECT slug FROM albums WHERE site_id = $1', [site.id]);
    const slug = uniqueSlug(base, taken.rows.map((r) => r.slug));
    const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM albums WHERE site_id = $1', [site.id]);
    const album = await query<{ id: string; slug: string }>(
      'INSERT INTO albums (title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,$4,$5) RETURNING id, slug',
      [title, slug, coverPath, pos.rows[0].n, site.id],
    );

    return NextResponse.json({
      ok: true,
      albumId: album.rows[0].id,
      albumSlug: album.rows[0].slug,
      artistId,
      artistName,
      coverPath,
    });
  } catch (e) {
    console.error('album-upload failed', e);
    return NextResponse.json({ ok: false, error: 'Could not create the album. Please try again.' }, { status: 500 });
  }
}
