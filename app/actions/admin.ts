'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin, createInvitation, createProfile, setPassword, disableUser, enableUser } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { deleteObject } from '@/lib/storage';
import { slugify, uniqueSlug } from '@/lib/slug';
import type { ActionResult } from './social';

export type { ActionResult };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;

async function newSlug(table: 'artists' | 'albums' | 'playlists', name: string): Promise<string> {
  const base = slugify(name);
  const res = await query<{ slug: string }>(`SELECT slug FROM ${table}`);
  return uniqueSlug(base, res.rows.map((r) => r.slug));
}

async function findOrCreateArtist(name: string): Promise<string> {
  const trimmed = name.trim();
  const res = await query<{ id: string }>('SELECT id FROM artists WHERE lower(name) = lower($1)', [trimmed]);
  if (res.rows[0]) return res.rows[0].id;
  const slug = await newSlug('artists', trimmed);
  const ins = await query<{ id: string }>('INSERT INTO artists (name, slug) VALUES ($1, $2) RETURNING id', [trimmed, slug]);
  return ins.rows[0].id;
}

// ---------- Tracks ----------

export async function updateTrackAction(
  trackId: string,
  fields: { title?: string; genre?: string; description?: string; lyrics?: string; youtube_id?: string },
): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const yt = fields.youtube_id?.trim() || null;
  if (yt && !YT_ID.test(yt)) return { ok: false, error: 'YouTube ID must be 11 characters (A-Z, 0-9, -, _).' };
  if (fields.title !== undefined && !fields.title.trim()) return { ok: false, error: 'Title is required.' };
  await query(
    `UPDATE tracks SET
       title = COALESCE($2, title),
       genre = $3,
       description = $4,
       lyrics = $5,
       youtube_id = $6
     WHERE id = $1`,
    [
      trackId,
      fields.title?.trim() || null,
      fields.genre?.trim() || null,
      fields.description?.trim() || null,
      fields.lyrics?.trim() || null,
      yt,
    ],
  );
  revalidatePath(`/track/${trackId}`);
  revalidatePath('/admin/tracks');
  revalidatePath('/');
  return { ok: true };
}

export async function setTrackArtistsAction(trackId: string, artistNames: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const names = artistNames.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) return { ok: false, error: 'At least one artist is required.' };
  await withTransaction(async (client) => {
    await client.query('DELETE FROM track_artists WHERE track_id=$1', [trackId]);
    for (let i = 0; i < names.length; i++) {
      const artistId = await findOrCreateArtist(names[i]);
      await client.query('INSERT INTO track_artists (track_id, artist_id, position) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [trackId, artistId, i]);
    }
  });
  revalidatePath(`/track/${trackId}`);
  revalidatePath('/');
  return { ok: true };
}

export async function deleteTrackAction(trackId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const res = await query<{ audio_path: string; image_path: string }>('SELECT audio_path, image_path FROM tracks WHERE id=$1', [trackId]);
  const track = res.rows[0];
  if (!track) return { ok: false, error: 'Track not found.' };
  // homepage_features has no FK — clear feature rows explicitly so orphans never linger.
  // Album membership is independent of featuring: removing a feature never deletes a track,
  // but permanently deleting a track does drop album_tracks links via FK cascade.
  await query("DELETE FROM homepage_features WHERE feature_type='track' AND ref_id=$1", [trackId]);
  await query('DELETE FROM tracks WHERE id=$1', [trackId]);
  await deleteObject(track.audio_path);
  if (track.image_path) await deleteObject(track.image_path);
  revalidatePath('/');
  revalidatePath('/admin/tracks');
  revalidatePath('/admin/featured');
  revalidatePath('/admin/albums');
  return { ok: true };
}

// ---------- Artists ----------

export async function setTrackImageAction(trackId: string, imagePath: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const old = await query<{ image_path: string }>('SELECT image_path FROM tracks WHERE id=$1', [trackId]);
  await query('UPDATE tracks SET image_path=$2 WHERE id=$1', [trackId, imagePath]);
  if (old.rows[0]?.image_path && old.rows[0].image_path !== imagePath) {
    await deleteObject(old.rows[0].image_path);
  }
  revalidatePath(`/track/${trackId}`);
  revalidatePath('/admin/tracks');
  revalidatePath('/');
  return { ok: true };
}

export async function saveArtistAction(
  id: string | null,
  fields: { name: string; bio?: string; image_path?: string | null },
): Promise<{ ok: boolean; error?: string; id?: string }> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const name = fields.name.trim();
  if (!name) return { ok: false, error: 'Name is required.' };
  if (id) {
    await query('UPDATE artists SET name=$2, bio=$3, image_path=COALESCE($4, image_path) WHERE id=$1', [
      id,
      name,
      fields.bio?.trim() || null,
      fields.image_path ?? null,
    ]);
    revalidatePath('/admin/artists');
    return { ok: true, id };
  }
  const slug = await newSlug('artists', name);
  const res = await query<{ id: string }>(
    'INSERT INTO artists (name, slug, bio, image_path) VALUES ($1,$2,$3,$4) RETURNING id',
    [name, slug, fields.bio?.trim() || null, fields.image_path ?? null],
  );
  revalidatePath('/admin/artists');
  return { ok: true, id: res.rows[0].id };
}

export async function deleteArtistAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const used = await query('SELECT 1 FROM track_artists WHERE artist_id=$1 LIMIT 1', [id]);
  if (used.rows.length > 0) return { ok: false, error: 'Artist has tracks. Remove them from tracks first.' };
  const img = await query<{ image_path: string | null }>('SELECT image_path FROM artists WHERE id=$1', [id]);
  await query('DELETE FROM artists WHERE id=$1', [id]);
  await query("DELETE FROM homepage_features WHERE feature_type='artist' AND ref_id=$1", [id]);
  if (img.rows[0]?.image_path) await deleteObject(img.rows[0].image_path);
  revalidatePath('/admin/artists');
  return { ok: true };
}

// ---------- Albums ----------

export async function saveAlbumAction(
  id: string | null,
  fields: { title: string; cover_path?: string | null },
): Promise<{ ok: boolean; error?: string; id?: string }> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const title = fields.title.trim();
  if (!title) return { ok: false, error: 'Title is required.' };
  if (id) {
    await query('UPDATE albums SET title=$2, cover_path=COALESCE($3, cover_path) WHERE id=$1', [id, title, fields.cover_path ?? null]);
    revalidatePath('/admin/albums');
    return { ok: true, id };
  }
  const slug = await newSlug('albums', title);
  const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM albums');
  const res = await query<{ id: string }>(
    'INSERT INTO albums (title, slug, cover_path, position) VALUES ($1,$2,$3,$4) RETURNING id',
    [title, slug, fields.cover_path ?? null, pos.rows[0].n],
  );
  revalidatePath('/admin/albums');
  return { ok: true, id: res.rows[0].id };
}

export async function deleteAlbumAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  // Deleting an album must not delete its tracks: album_tracks cascades, tracks remain.
  await query('DELETE FROM albums WHERE id=$1', [id]);
  await query("DELETE FROM homepage_features WHERE feature_type='album' AND ref_id=$1", [id]);
  revalidatePath('/admin/albums');
  revalidatePath('/');
  return { ok: true };
}

export async function setAlbumTracksAction(albumId: string, trackIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  await withTransaction(async (client) => {
    await client.query('DELETE FROM album_tracks WHERE album_id=$1', [albumId]);
    for (let i = 0; i < trackIds.length; i++) {
      await client.query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumId, trackIds[i], i]);
    }
  });
  const slug = await query<{ slug: string }>('SELECT slug FROM albums WHERE id=$1', [albumId]);
  if (slug.rows[0]) revalidatePath(`/album/${slug.rows[0].slug}`);
  revalidatePath('/admin/albums');
  return { ok: true };
}

export async function reorderAlbumsAction(orderedIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  for (let i = 0; i < orderedIds.length; i++) {
    await query('UPDATE albums SET position=$2 WHERE id=$1', [orderedIds[i], i]);
  }
  revalidatePath('/admin/albums');
  revalidatePath('/');
  return { ok: true };
}

// ---------- Playlists ----------

export async function savePlaylistAction(
  id: string | null,
  fields: { title: string; cover_path?: string | null },
): Promise<{ ok: boolean; error?: string; id?: string }> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const title = fields.title.trim();
  if (!title) return { ok: false, error: 'Title is required.' };
  if (id) {
    await query('UPDATE playlists SET title=$2, cover_path=COALESCE($3, cover_path) WHERE id=$1', [id, title, fields.cover_path ?? null]);
    revalidatePath('/admin/playlists');
    return { ok: true, id };
  }
  const slug = await newSlug('playlists', title);
  const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM playlists');
  const res = await query<{ id: string }>(
    'INSERT INTO playlists (title, slug, cover_path, position) VALUES ($1,$2,$3,$4) RETURNING id',
    [title, slug, fields.cover_path ?? null, pos.rows[0].n],
  );
  revalidatePath('/admin/playlists');
  return { ok: true, id: res.rows[0].id };
}

export async function deletePlaylistAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  await query('DELETE FROM playlists WHERE id=$1', [id]); // tracks remain
  await query("DELETE FROM homepage_features WHERE feature_type='playlist' AND ref_id=$1", [id]);
  revalidatePath('/admin/playlists');
  revalidatePath('/');
  return { ok: true };
}

export async function setPlaylistTracksAction(playlistId: string, trackIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  await withTransaction(async (client) => {
    await client.query('DELETE FROM playlist_tracks WHERE playlist_id=$1', [playlistId]);
    for (let i = 0; i < trackIds.length; i++) {
      await client.query('INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES ($1,$2,$3)', [playlistId, trackIds[i], i]);
    }
  });
  const slug = await query<{ slug: string }>('SELECT slug FROM playlists WHERE id=$1', [playlistId]);
  if (slug.rows[0]) revalidatePath(`/playlist/${slug.rows[0].slug}`);
  revalidatePath('/admin/playlists');
  return { ok: true };
}

export async function reorderPlaylistsAction(orderedIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  for (let i = 0; i < orderedIds.length; i++) {
    await query('UPDATE playlists SET position=$2 WHERE id=$1', [orderedIds[i], i]);
  }
  revalidatePath('/admin/playlists');
  revalidatePath('/');
  return { ok: true };
}

// ---------- Homepage features ----------
// Featured rows are a separate list from albums/playlists. Toggling a feature only
// writes homepage_features — it never deletes tracks or album_tracks rows.

export async function toggleHomepageFeatureAction(
  featureType: 'track' | 'artist' | 'album' | 'playlist',
  refId: string,
  on: boolean,
): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  if (on) {
    const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM homepage_features');
    await query(
      'INSERT INTO homepage_features (feature_type, ref_id, position) VALUES ($1,$2,$3) ON CONFLICT (feature_type, ref_id) DO NOTHING',
      [featureType, refId, pos.rows[0].n],
    );
  } else {
    // Unfeature only — track remains in the library and in every album it belongs to.
    await query('DELETE FROM homepage_features WHERE feature_type=$1 AND ref_id=$2', [featureType, refId]);
  }
  revalidatePath('/');
  revalidatePath('/admin/featured');
  revalidatePath('/admin/tracks');
  revalidatePath('/admin/albums');
  revalidatePath('/admin/artists');
  revalidatePath('/admin/playlists');
  return { ok: true };
}

/**
 * Replace the featured-tracks list entirely. Does not touch tracks, albums, or
 * other feature types (artists/albums/playlists stay as-is).
 */
export async function setFeaturedTracksAction(trackIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const unique = [...new Set(trackIds.filter(Boolean))];
  if (unique.length > 0) {
    const existing = await query<{ id: string }>('SELECT id FROM tracks WHERE id = ANY($1::uuid[])', [unique]);
    const found = new Set(existing.rows.map((r) => r.id));
    if (found.size !== unique.length) {
      return { ok: false, error: 'One or more tracks were not found.' };
    }
  }
  await withTransaction(async (client) => {
    await client.query("DELETE FROM homepage_features WHERE feature_type = 'track'");
    for (let i = 0; i < unique.length; i++) {
      await client.query(
        'INSERT INTO homepage_features (feature_type, ref_id, position) VALUES ($1,$2,$3)',
        ['track', unique[i], i],
      );
    }
  });
  revalidatePath('/');
  revalidatePath('/admin/featured');
  revalidatePath('/admin/tracks');
  return { ok: true };
}

/** Remove a track from the featured list only (alias for toggle off — never deletes the track). */
export async function unfeatureTrackAction(trackId: string): Promise<ActionResult> {
  return toggleHomepageFeatureAction('track', trackId, false);
}

// ---------- Users & invitations ----------

export async function createInvitationAction(email: string): Promise<{ ok: boolean; error?: string; token?: string }> {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const trimmed = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) return { ok: false, error: 'Valid email required.' };
  const inv = await createInvitation(trimmed, admin.id);
  revalidatePath('/admin/users');
  return { ok: true, token: inv.token };
}

export async function createUserAction(email: string, password: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const trimmed = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) return { ok: false, error: 'Valid email required.' };
  if (password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  const existing = await query('SELECT 1 FROM profiles WHERE email=$1', [trimmed]);
  if (existing.rows.length > 0) return { ok: false, error: 'User already exists.' };
  const profile = await createProfile(trimmed, 'listener');
  await setPassword(profile.id, password);
  revalidatePath('/admin/users');
  return { ok: true };
}

export async function setUserDisabledAction(userId: string, disabled: boolean): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  if (disabled) await disableUser(userId);
  else await enableUser(userId);
  revalidatePath('/admin/users');
  return { ok: true };
}

export async function resetUserPasswordAction(userId: string, password: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  if (password.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  await setPassword(userId, password);
  return { ok: true };
}

export async function deleteInvitationAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  await query('DELETE FROM invitations WHERE id=$1', [id]);
  revalidatePath('/admin/users');
  return { ok: true };
}

// ---------- Moderation ----------

export async function resolveReportAction(reportId: string, action: 'restore' | 'delete'): Promise<ActionResult> {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const res = await query<{ comment_id: string }>(
    'UPDATE comment_reports SET resolved_at=NOW(), resolved_by=$2, action=$3 WHERE id=$1 AND resolved_at IS NULL RETURNING comment_id',
    [reportId, admin.id, action],
  );
  const report = res.rows[0];
  if (!report) return { ok: false, error: 'Report not found or already resolved.' };
  if (action === 'delete') {
    await query('UPDATE comments SET is_deleted=true WHERE id=$1', [report.comment_id]);
  }
  revalidatePath('/admin/comments');
  return { ok: true };
}
