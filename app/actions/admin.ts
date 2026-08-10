'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { requireAdmin, createInvitation, createProfile, setPassword, disableUser, enableUser } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { deleteObject, safeObjectPath } from '@/lib/storage';
import { slugify, uniqueSlug } from '@/lib/slug';
import { ADMIN_SITE_COOKIE, getAdminSite, getSiteBySlug } from '@/lib/site';
import type { ActionResult } from './social';

export type { ActionResult };

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * An image path handed to a server action must name a real upload owned by the current
 * site: traversal-free and bucket-prefixed (safeObjectPath), inside jdtunes-images, and
 * under this site's own folder — uploads are stored as jdtunes-images/<site>/<uuid>.<ext>.
 */
function ownedImagePath(objectPath: string, siteSlug: string): string | null {
  if (typeof objectPath !== 'string') return null;
  const safe = safeObjectPath(objectPath);
  if (!safe) return null;
  const cleanSite = siteSlug.replace(/[^A-Za-z0-9-]/g, '_');
  if (!safe.startsWith(`jdtunes-images/${cleanSite}/`)) return null;
  return safe;
}

/**
 * Delete an image object only when no row still references it. Used both for the replaced
 * (old) object and for cleaning up a fresh upload whose association failed — this keeps a
 * failed replacement from destroying artwork that is still in use elsewhere.
 */
async function deleteImageIfUnreferenced(objectPath: string): Promise<void> {
  const refs = await query(
    `SELECT 1 FROM (
       SELECT image_path AS p FROM tracks
       UNION ALL SELECT cover_path FROM albums
       UNION ALL SELECT cover_path FROM playlists
       UNION ALL SELECT image_path FROM artists
     ) refs WHERE p = $1 LIMIT 1`,
    [objectPath],
  );
  if (refs.rows.length === 0) await deleteObject(objectPath);
}

/** Switch the admin-selected site (httpOnly cookie); scopes every admin page/action below. */
export async function setAdminSite(siteSlug: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getSiteBySlug(siteSlug);
  if (!site) return { ok: false, error: 'Unknown site.' };
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_SITE_COOKIE, site.slug, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
  });
  revalidatePath('/admin', 'layout');
  return { ok: true };
}

async function newSlug(table: 'artists' | 'albums' | 'playlists', name: string, siteId: string): Promise<string> {
  const base = slugify(name);
  const res = await query<{ slug: string }>(`SELECT slug FROM ${table} WHERE site_id = $1`, [siteId]);
  return uniqueSlug(base, res.rows.map((r) => r.slug));
}

async function findOrCreateArtist(name: string, siteId: string): Promise<string> {
  const trimmed = name.trim();
  const res = await query<{ id: string }>('SELECT id FROM artists WHERE lower(name) = lower($1) AND site_id = $2', [trimmed, siteId]);
  if (res.rows[0]) return res.rows[0].id;
  const slug = await newSlug('artists', trimmed, siteId);
  const ins = await query<{ id: string }>('INSERT INTO artists (name, slug, site_id) VALUES ($1, $2, $3) RETURNING id', [trimmed, slug, siteId]);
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
  const site = await getAdminSite();
  const yt = fields.youtube_id?.trim() || null;
  if (yt && !YT_ID.test(yt)) return { ok: false, error: 'YouTube ID must be 11 characters (A-Z, 0-9, -, _).' };
  if (fields.title !== undefined && !fields.title.trim()) return { ok: false, error: 'Title is required.' };
  const res = await query(
    `UPDATE tracks SET
       title = COALESCE($2, title),
       genre = $3,
       description = $4,
       lyrics = $5,
       youtube_id = $6
     WHERE id = $1 AND site_id = $7`,
    [
      trackId,
      fields.title?.trim() || null,
      fields.genre?.trim() || null,
      fields.description?.trim() || null,
      fields.lyrics?.trim() || null,
      yt,
      site.id,
    ],
  );
  if (res.rowCount === 0) return { ok: false, error: 'Track not found.' };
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
  const site = await getAdminSite();
  const owned = await query('SELECT 1 FROM tracks WHERE id=$1 AND site_id=$2', [trackId, site.id]);
  if (!owned.rows[0]) return { ok: false, error: 'Track not found.' };
  const names = artistNames.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) return { ok: false, error: 'At least one artist is required.' };
  await withTransaction(async (client) => {
    await client.query('DELETE FROM track_artists WHERE track_id=$1', [trackId]);
    for (let i = 0; i < names.length; i++) {
      const artistId = await findOrCreateArtist(names[i], site.id);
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
  const site = await getAdminSite();
  const res = await query<{ audio_path: string; image_path: string }>(
    'SELECT audio_path, image_path FROM tracks WHERE id=$1 AND site_id=$2',
    [trackId, site.id],
  );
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

// ---------- Artwork replacement ----------

/**
 * Replace a track's cover with an already-uploaded image (via /api/admin/images).
 * Ordering matters: the DB is pointed at the new object first; only then is the old
 * object removed, and only if nothing else references it. If the association cannot be
 * made (track missing, DB failure), the existing artwork is left untouched and the fresh
 * upload is cleaned up so it does not linger as an orphan.
 */
export async function setTrackImageAction(trackId: string, imagePath: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  if (!UUID_RE.test(trackId)) return { ok: false, error: 'Track not found.' };
  const newPath = ownedImagePath(imagePath, site.slug);
  if (!newPath) return { ok: false, error: 'Invalid image path.' };
  const old = await query<{ image_path: string | null }>('SELECT image_path FROM tracks WHERE id=$1 AND site_id=$2', [trackId, site.id]);
  if (!old.rows[0]) {
    await deleteImageIfUnreferenced(newPath);
    return { ok: false, error: 'Track not found.' };
  }
  try {
    await query('UPDATE tracks SET image_path=$2 WHERE id=$1', [trackId, newPath]);
  } catch {
    await deleteImageIfUnreferenced(newPath);
    return { ok: false, error: 'Could not update the track cover. Please try again.' };
  }
  const oldPath = old.rows[0].image_path;
  if (oldPath && oldPath !== newPath) await deleteImageIfUnreferenced(oldPath);
  revalidatePath(`/track/${trackId}`);
  revalidatePath('/admin/tracks');
  revalidatePath('/');
  return { ok: true };
}

/** Album-cover counterpart of setTrackImageAction — same ordering and cleanup guarantees. */
export async function setAlbumImageAction(albumId: string, imagePath: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  if (!UUID_RE.test(albumId)) return { ok: false, error: 'Album not found.' };
  const newPath = ownedImagePath(imagePath, site.slug);
  if (!newPath) return { ok: false, error: 'Invalid image path.' };
  const old = await query<{ cover_path: string | null; slug: string }>(
    'SELECT cover_path, slug FROM albums WHERE id=$1 AND site_id=$2',
    [albumId, site.id],
  );
  if (!old.rows[0]) {
    await deleteImageIfUnreferenced(newPath);
    return { ok: false, error: 'Album not found.' };
  }
  try {
    await query('UPDATE albums SET cover_path=$2 WHERE id=$1', [albumId, newPath]);
  } catch {
    await deleteImageIfUnreferenced(newPath);
    return { ok: false, error: 'Could not update the album cover. Please try again.' };
  }
  const oldPath = old.rows[0].cover_path;
  if (oldPath && oldPath !== newPath) await deleteImageIfUnreferenced(oldPath);
  revalidatePath(`/album/${old.rows[0].slug}`);
  revalidatePath('/admin/albums');
  revalidatePath('/');
  return { ok: true };
}

// ---------- Artists ----------

export async function saveArtistAction(
  id: string | null,
  fields: { name: string; bio?: string; image_path?: string | null },
): Promise<{ ok: boolean; error?: string; id?: string }> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  const name = fields.name.trim();
  if (!name) return { ok: false, error: 'Name is required.' };
  if (id) {
    const res = await query(
      'UPDATE artists SET name=$2, bio=$3, image_path=COALESCE($4, image_path) WHERE id=$1 AND site_id=$5',
      [id, name, fields.bio?.trim() || null, fields.image_path ?? null, site.id],
    );
    if (res.rowCount === 0) return { ok: false, error: 'Artist not found.' };
    revalidatePath('/admin/artists');
    return { ok: true, id };
  }
  const slug = await newSlug('artists', name, site.id);
  const res = await query<{ id: string }>(
    'INSERT INTO artists (name, slug, bio, image_path, site_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [name, slug, fields.bio?.trim() || null, fields.image_path ?? null, site.id],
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
  const site = await getAdminSite();
  const owned = await query<{ image_path: string | null }>('SELECT image_path FROM artists WHERE id=$1 AND site_id=$2', [id, site.id]);
  if (!owned.rows[0]) return { ok: false, error: 'Artist not found.' };
  const used = await query('SELECT 1 FROM track_artists WHERE artist_id=$1 LIMIT 1', [id]);
  if (used.rows.length > 0) return { ok: false, error: 'Artist has tracks. Remove them from tracks first.' };
  await query('DELETE FROM artists WHERE id=$1', [id]);
  await query("DELETE FROM homepage_features WHERE feature_type='artist' AND ref_id=$1", [id]);
  if (owned.rows[0].image_path) await deleteObject(owned.rows[0].image_path);
  revalidatePath('/admin/artists');
  return { ok: true };
}

// ---------- Collection membership ----------

/**
 * Normalise and validate an ordered track-ID list before a membership rewrite:
 * blanks are dropped, duplicates keep their first occurrence, and every ID must be
 * a well-formed UUID naming a track owned by the current site. Returning a clear
 * error here keeps raw FK / same-site-trigger exceptions out of the client.
 * An empty result is valid — it clears the collection, leaving standalone tracks.
 */
async function validateCollectionTrackIds(
  trackIds: string[],
  siteId: string,
): Promise<{ ids: string[]; error?: string }> {
  const ids = [...new Set(trackIds.filter((id) => typeof id === 'string' && id.trim()))];
  if (ids.length === 0) return { ids };
  if (ids.some((id) => !UUID_RE.test(id))) {
    return { ids: [], error: 'One or more track IDs are invalid.' };
  }
  const existing = await query<{ id: string }>('SELECT id FROM tracks WHERE id = ANY($1::uuid[]) AND site_id = $2', [ids, siteId]);
  if (existing.rows.length !== ids.length) {
    return { ids: [], error: 'One or more tracks were not found in this site.' };
  }
  return { ids };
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
  const site = await getAdminSite();
  const title = fields.title.trim();
  if (!title) return { ok: false, error: 'Title is required.' };
  if (id) {
    const res = await query(
      'UPDATE albums SET title=$2, cover_path=COALESCE($3, cover_path) WHERE id=$1 AND site_id=$4',
      [id, title, fields.cover_path ?? null, site.id],
    );
    if (res.rowCount === 0) return { ok: false, error: 'Album not found.' };
    revalidatePath('/admin/albums');
    return { ok: true, id };
  }
  const slug = await newSlug('albums', title, site.id);
  const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM albums WHERE site_id=$1', [site.id]);
  const res = await query<{ id: string }>(
    'INSERT INTO albums (title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [title, slug, fields.cover_path ?? null, pos.rows[0].n, site.id],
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
  const site = await getAdminSite();
  // Deleting an album must not delete its tracks: album_tracks cascades, tracks remain.
  const res = await query('DELETE FROM albums WHERE id=$1 AND site_id=$2', [id, site.id]);
  if (res.rowCount === 0) return { ok: false, error: 'Album not found.' };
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
  const site = await getAdminSite();
  const album = await query<{ slug: string }>('SELECT slug FROM albums WHERE id=$1 AND site_id=$2', [albumId, site.id]);
  if (!album.rows[0]) return { ok: false, error: 'Album not found.' };
  const { ids, error } = await validateCollectionTrackIds(trackIds, site.id);
  if (error) return { ok: false, error };
  try {
    await withTransaction(async (client) => {
      await client.query('DELETE FROM album_tracks WHERE album_id=$1', [albumId]);
      for (let i = 0; i < ids.length; i++) {
        await client.query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [albumId, ids[i], i]);
      }
    });
  } catch {
    return { ok: false, error: 'Could not save the album tracks. Please try again.' };
  }
  revalidatePath(`/album/${album.rows[0].slug}`);
  revalidatePath('/admin/albums');
  return { ok: true };
}

export async function reorderAlbumsAction(orderedIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  for (let i = 0; i < orderedIds.length; i++) {
    await query('UPDATE albums SET position=$2 WHERE id=$1 AND site_id=$3', [orderedIds[i], i, site.id]);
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
  const site = await getAdminSite();
  const title = fields.title.trim();
  if (!title) return { ok: false, error: 'Title is required.' };
  if (id) {
    const res = await query(
      'UPDATE playlists SET title=$2, cover_path=COALESCE($3, cover_path) WHERE id=$1 AND site_id=$4',
      [id, title, fields.cover_path ?? null, site.id],
    );
    if (res.rowCount === 0) return { ok: false, error: 'Playlist not found.' };
    revalidatePath('/admin/playlists');
    return { ok: true, id };
  }
  const slug = await newSlug('playlists', title, site.id);
  const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM playlists WHERE site_id=$1', [site.id]);
  const res = await query<{ id: string }>(
    'INSERT INTO playlists (title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [title, slug, fields.cover_path ?? null, pos.rows[0].n, site.id],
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
  const site = await getAdminSite();
  const res = await query('DELETE FROM playlists WHERE id=$1 AND site_id=$2', [id, site.id]); // tracks remain
  if (res.rowCount === 0) return { ok: false, error: 'Playlist not found.' };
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
  const site = await getAdminSite();
  const playlist = await query<{ slug: string }>('SELECT slug FROM playlists WHERE id=$1 AND site_id=$2', [playlistId, site.id]);
  if (!playlist.rows[0]) return { ok: false, error: 'Playlist not found.' };
  const { ids, error } = await validateCollectionTrackIds(trackIds, site.id);
  if (error) return { ok: false, error };
  try {
    await withTransaction(async (client) => {
      await client.query('DELETE FROM playlist_tracks WHERE playlist_id=$1', [playlistId]);
      for (let i = 0; i < ids.length; i++) {
        await client.query('INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES ($1,$2,$3)', [playlistId, ids[i], i]);
      }
    });
  } catch {
    return { ok: false, error: 'Could not save the playlist tracks. Please try again.' };
  }
  revalidatePath(`/playlist/${playlist.rows[0].slug}`);
  revalidatePath('/admin/playlists');
  return { ok: true };
}

export async function reorderPlaylistsAction(orderedIds: string[]): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  for (let i = 0; i < orderedIds.length; i++) {
    await query('UPDATE playlists SET position=$2 WHERE id=$1 AND site_id=$3', [orderedIds[i], i, site.id]);
  }
  revalidatePath('/admin/playlists');
  revalidatePath('/');
  return { ok: true };
}

// ---------- Homepage features ----------
// Featured rows are a separate list from albums/playlists. Toggling a feature only
// writes homepage_features — it never deletes tracks or album_tracks rows.

const FEATURE_REF_TABLE = { track: 'tracks', artist: 'artists', album: 'albums', playlist: 'playlists' } as const;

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
  if (!(featureType in FEATURE_REF_TABLE)) return { ok: false, error: 'Invalid feature type.' };
  const site = await getAdminSite();
  if (on) {
    const owned = await query(`SELECT 1 FROM ${FEATURE_REF_TABLE[featureType]} WHERE id=$1 AND site_id=$2`, [refId, site.id]);
    if (!owned.rows[0]) return { ok: false, error: 'Item not found.' };
    const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM homepage_features WHERE site_id=$1', [site.id]);
    await query(
      'INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ($1,$2,$3,$4) ON CONFLICT (site_id, feature_type, ref_id) DO NOTHING',
      [featureType, refId, pos.rows[0].n, site.id],
    );
  } else {
    // Unfeature only — track remains in the library and in every album it belongs to.
    await query('DELETE FROM homepage_features WHERE feature_type=$1 AND ref_id=$2 AND site_id=$3', [featureType, refId, site.id]);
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
  const site = await getAdminSite();
  const unique = [...new Set(trackIds.filter(Boolean))];
  if (unique.length > 0) {
    const existing = await query<{ id: string }>('SELECT id FROM tracks WHERE id = ANY($1::uuid[]) AND site_id = $2', [unique, site.id]);
    const found = new Set(existing.rows.map((r) => r.id));
    if (found.size !== unique.length) {
      return { ok: false, error: 'One or more tracks were not found.' };
    }
  }
  await withTransaction(async (client) => {
    await client.query("DELETE FROM homepage_features WHERE feature_type = 'track' AND site_id = $1", [site.id]);
    for (let i = 0; i < unique.length; i++) {
      await client.query(
        'INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ($1,$2,$3,$4)',
        ['track', unique[i], i, site.id],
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
  const site = await getAdminSite();
  const res = await query<{ comment_id: string }>(
    `UPDATE comment_reports SET resolved_at=NOW(), resolved_by=$2, action=$3
     WHERE id=$1 AND resolved_at IS NULL
       AND EXISTS (
         SELECT 1 FROM comments c JOIN tracks t ON t.id = c.track_id
         WHERE c.id = comment_reports.comment_id AND t.site_id = $4
       )
     RETURNING comment_id`,
    [reportId, admin.id, action, site.id],
  );
  const report = res.rows[0];
  if (!report) return { ok: false, error: 'Report not found or already resolved.' };
  if (action === 'delete') {
    await query('UPDATE comments SET is_deleted=true WHERE id=$1', [report.comment_id]);
  }
  revalidatePath('/admin/comments');
  return { ok: true };
}
