'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { requireAdmin, createInvitation, createProfile, setPassword, disableUser, enableUser } from '@/lib/auth';
import { query, withTransaction } from '@/lib/db';
import { deleteObject } from '@/lib/storage';
import {
  newSlug,
  validateCollectionTrackIds,
  updateTrackMetadata,
  setTrackArtists,
  deleteTrack,
  setTrackImage,
  setAlbumImage,
  saveAlbum,
  deleteAlbum,
  setAlbumTracks,
  setFeaturedAlbum,
} from '@/lib/content-admin';
import { ADMIN_SITE_COOKIE, getAdminSite, getSiteBySlug } from '@/lib/site';
import type { ActionResult } from './social';

export type { ActionResult };

// Business logic lives in lib/content-admin.ts (shared with the content API, issue #5);
// the actions below add auth, site resolution and cache revalidation around it.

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
  const res = await updateTrackMetadata(site, trackId, fields);
  if (!res.ok) return res;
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
  const res = await setTrackArtists(site, trackId, artistNames);
  if (!res.ok) return res;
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
  const res = await deleteTrack(site, trackId);
  if (!res.ok) return res;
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
  const res = await setTrackImage(site, trackId, imagePath);
  if (!res.ok) return res;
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
  const res = await setAlbumImage(site, albumId, imagePath);
  if (!res.ok) return res;
  const album = await query<{ slug: string }>('SELECT slug FROM albums WHERE id=$1', [albumId]);
  if (album.rows[0]) revalidatePath(`/album/${album.rows[0].slug}`);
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
  const res = await saveAlbum(site, id, fields);
  if (!res.ok) return res;
  revalidatePath('/admin/albums');
  return res;
}

export async function deleteAlbumAction(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  const res = await deleteAlbum(site, id);
  if (!res.ok) return res;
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
  const res = await setAlbumTracks(site, albumId, trackIds);
  if (!res.ok) return res;
  const album = await query<{ slug: string }>('SELECT slug FROM albums WHERE id=$1', [albumId]);
  if (album.rows[0]) revalidatePath(`/album/${album.rows[0].slug}`);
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

// ---------- Featured album (issue #14) ----------

/**
 * Set, change or clear the featured album for the admin-selected site. Null clears.
 * This is the singular discography lead — independent from homepage feature toggles.
 */
export async function setFeaturedAlbumAction(albumId: string | null): Promise<ActionResult> {
  try {
    await requireAdmin();
  } catch {
    return { ok: false, error: 'Admin only.' };
  }
  const site = await getAdminSite();
  const res = await setFeaturedAlbum(site, albumId);
  if (!res.ok) return res;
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
