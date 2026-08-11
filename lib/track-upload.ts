// Shared track-upload pipeline (issue #5): used by the legacy admin upload route
// (app/api/admin/upload) and the content API (app/api/admin/content/tracks) so both
// enforce identical validation, metadata extraction, storage layout and failure safety.
// Auth and site resolution happen in the calling route; this assumes an admin + site.
import crypto from 'node:crypto';
import * as mm from 'music-metadata';
import { query, withTransaction } from './db';
import { deleteObject, objectExists, saveFile, safeObjectPath } from './storage';
import { extractMp3Metadata, type ExtractedMetadata } from './metadata';
import { findOrCreateArtist, ownedImagePath, UUID_RE, YT_ID } from './content-admin';
import type { Site } from './types';

export const MAX_TRACK_BYTES = 50 * 1024 * 1024; // 50MB
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
export const IMAGE_MIME = /^image\/(jpeg|png|webp)$/;

export function imageExtFor(mime: string): string {
  return mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
}

export type UploadOutcome =
  | { ok: true; trackId: string; extracted: ExtractedMetadata }
  | { ok: false; status: number; error: string };

/**
 * Admin track upload: multipart with `file` (MP3, ≤50MB, required), `cover` (image,
 * optional if the MP3 has embedded artwork) and optional metadata fields. Publishes
 * immediately. On a database failure after files were stored, the fresh audio/cover
 * objects are removed so a failed upload never leaves orphans (reused existing images
 * are never touched).
 */
export async function uploadTrackFromFormData(form: FormData, site: Site): Promise<UploadOutcome> {
  const file = form.get('file');
  if (!(file instanceof File)) {
    return { ok: false, status: 400, error: 'MP3 file is required.' };
  }
  const isMp3 = file.type === 'audio/mpeg' || /\.mp3$/i.test(file.name);
  if (!isMp3) return { ok: false, status: 400, error: 'Only MP3 files are supported.' };
  if (file.size <= 0) return { ok: false, status: 400, error: 'Empty file.' };
  if (file.size > MAX_TRACK_BYTES) return { ok: false, status: 400, error: 'File exceeds the 50MB limit.' };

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
    return { ok: false, status: 400, error: 'Invalid YouTube video ID (11 chars expected).' };
  }

  const artistNames = (str('artists') || meta.artist || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (artistNames.length === 0) {
    return { ok: false, status: 400, error: 'At least one artist is required.' };
  }

  const trackId = crypto.randomUUID();

  // Cover priority: explicit upload → embedded MP3 art → shared album cover path → album cover lookup.
  let imagePath: string | null = null;
  let freshImageStored = false;
  let reusedExistingImage = false;
  const cover = form.get('cover');
  const albumId = str('album_id');
  const coverPathField = str('cover_path');
  // A malformed album_id must be a clean 400, not a Postgres cast failure (500).
  if (albumId && !UUID_RE.test(albumId)) {
    return { ok: false, status: 400, error: 'Album not found.' };
  }
  // A client-supplied cover_path must name an image owned by THIS site — accepting
  // another site's folder would break site isolation (and the cleanup guarantees).
  if (coverPathField && !ownedImagePath(coverPathField, site.slug)) {
    return { ok: false, status: 400, error: 'Invalid image path.' };
  }
  if (coverPathField && !(await objectExists(coverPathField))) {
    return { ok: false, status: 400, error: 'Invalid image path.' };
  }
  // Validate album ownership before storing any newly uploaded cover, so an invalid
  // album_id cannot leave a fresh image orphaned.
  let albumCoverPath: string | null = null;
  if (albumId) {
    const albumOwned = await query<{ cover_path: string | null }>(
      'SELECT cover_path FROM albums WHERE id=$1 AND site_id=$2',
      [albumId, site.id],
    );
    if (!albumOwned.rows[0]) return { ok: false, status: 400, error: 'Album not found.' };
    albumCoverPath = albumOwned.rows[0].cover_path;
    // A database path is not proof that the object still exists. Clear a stale album
    // reference rather than propagating a broken image to a new track.
    if (albumCoverPath && !(await objectExists(albumCoverPath))) {
      await query('UPDATE albums SET cover_path=NULL WHERE id=$1 AND site_id=$2 AND cover_path=$3', [albumId, site.id, albumCoverPath]);
      albumCoverPath = null;
    }
  }
  if (cover instanceof File && cover.size > 0) {
    if (!IMAGE_MIME.test(cover.type)) {
      return { ok: false, status: 400, error: 'Cover must be a JPEG, PNG, or WebP image.' };
    }
    imagePath = await saveFile('jdtunes-images', site.slug, `${trackId}${imageExtFor(cover.type)}`, Buffer.from(await cover.arrayBuffer()));
    freshImageStored = true;
  } else if (picture) {
    const ext = picture.format.includes('png') ? '.png' : '.jpg';
    imagePath = await saveFile('jdtunes-images', site.slug, `${trackId}${ext}`, Buffer.from(picture.data));
    freshImageStored = true;
  } else if (coverPathField) {
    // Ownership already validated above — reuse the normalised safe path.
    imagePath = safeObjectPath(coverPathField);
    reusedExistingImage = true;
  } else if (albumId && albumCoverPath) {
    imagePath = albumCoverPath;
    reusedExistingImage = true;
  }
  if (!imagePath) {
    return {
      ok: false,
      status: 400,
      error:
        'A cover image is required (upload one, embed artwork in the MP3, or attach the track to an album that already has a cover).',
    };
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
    // Failure safety: the row does not exist, so the freshly stored objects are orphans.
    console.error('track upload failed after storage write', e);
    await deleteObject(audioPath);
    if (freshImageStored && imagePath) await deleteObject(imagePath);
    return { ok: false, status: 500, error: 'Could not save the track. Please try again.' };
  }

  return { ok: true, trackId, extracted: meta };
}
