// Site-scoped content-management operations shared by the admin server actions
// (app/actions/admin.ts) and the content management API (app/api/admin/content/*).
// Nothing in here authenticates or touches next/headers — callers enforce auth and
// pick the site; these functions assume an admin already resolved both.
import { query, withTransaction } from './db';
import { deleteObject, getPublicImageUrl, objectExists, safeObjectPath } from './storage';
import { slugify, uniqueSlug } from './slug';
import type { Album, Artist, Site, TrackWithArtists } from './types';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export type ContentResult = { ok: true; id?: string } | { ok: false; error: string };

/**
 * An image path handed in by a client must name a real upload owned by the current
 * site: traversal-free and bucket-prefixed (safeObjectPath), inside jdtunes-images, and
 * under this site's own folder — uploads are stored as jdtunes-images/<site>/<uuid>.<ext>.
 */
export function ownedImagePath(objectPath: string, siteSlug: string): string | null {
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
export async function deleteImageIfUnreferenced(objectPath: string): Promise<void> {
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

export async function newSlug(table: 'artists' | 'albums' | 'playlists', name: string, siteId: string): Promise<string> {
  const base = slugify(name);
  const res = await query<{ slug: string }>(`SELECT slug FROM ${table} WHERE site_id = $1`, [siteId]);
  return uniqueSlug(base, res.rows.map((r) => r.slug));
}

export async function findOrCreateArtist(name: string, siteId: string): Promise<string> {
  const trimmed = name.trim();
  const res = await query<{ id: string }>('SELECT id FROM artists WHERE lower(name) = lower($1) AND site_id = $2', [trimmed, siteId]);
  if (res.rows[0]) return res.rows[0].id;
  const slug = await newSlug('artists', trimmed, siteId);
  const ins = await query<{ id: string }>('INSERT INTO artists (name, slug, site_id) VALUES ($1, $2, $3) RETURNING id', [trimmed, slug, siteId]);
  return ins.rows[0].id;
}

/**
 * Normalise and validate an ordered track-ID list before a membership rewrite:
 * blanks are dropped, duplicates keep their first occurrence, and every ID must be
 * a well-formed UUID naming a track owned by the current site. Returning a clear
 * error here keeps raw FK / same-site-trigger exceptions out of the client.
 * An empty result is valid — it clears the collection, leaving standalone tracks.
 */
export async function validateCollectionTrackIds(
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

// ---------- Tracks ----------

export interface TrackMetadataFields {
  title?: string;
  genre?: string;
  description?: string;
  lyrics?: string;
  youtube_id?: string;
}

/**
 * Update a track's metadata. Title is kept when omitted; the other fields are set to the
 * supplied value (null clears them), matching the admin edit form which always submits
 * every field. API PATCH callers merge current values first for true partial updates.
 */
export async function updateTrackMetadata(site: Site, trackId: string, fields: TrackMetadataFields): Promise<ContentResult> {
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
  return { ok: true, id: trackId };
}

export async function setTrackArtists(site: Site, trackId: string, artistNames: string[]): Promise<ContentResult> {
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
  return { ok: true, id: trackId };
}

export async function deleteTrack(site: Site, trackId: string): Promise<ContentResult> {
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
  return { ok: true, id: trackId };
}

// ---------- Artwork replacement ----------

/**
 * Replace a track's cover with an already-uploaded image. Ordering matters: the DB is
 * pointed at the new object first; only then is the old object removed, and only if
 * nothing else references it. If the association cannot be made (track missing, DB
 * failure), the existing artwork is left untouched and the fresh upload is cleaned up
 * so it does not linger as an orphan.
 */
export async function setTrackImage(site: Site, trackId: string, imagePath: string): Promise<ContentResult> {
  if (!UUID_RE.test(trackId)) return { ok: false, error: 'Track not found.' };
  const newPath = ownedImagePath(imagePath, site.slug);
  if (!newPath || !(await objectExists(newPath))) return { ok: false, error: 'Invalid image path.' };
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
  return { ok: true, id: trackId };
}

/** Album-cover counterpart of setTrackImage — same ordering and cleanup guarantees. */
export async function setAlbumImage(site: Site, albumId: string, imagePath: string): Promise<ContentResult> {
  if (!UUID_RE.test(albumId)) return { ok: false, error: 'Album not found.' };
  const newPath = ownedImagePath(imagePath, site.slug);
  if (!newPath || !(await objectExists(newPath))) return { ok: false, error: 'Invalid image path.' };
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
  return { ok: true, id: albumId };
}

// ---------- Albums ----------

export async function saveAlbum(
  site: Site,
  id: string | null,
  fields: { title: string; cover_path?: string | null },
): Promise<ContentResult> {
  const title = fields.title.trim();
  if (!title) return { ok: false, error: 'Title is required.' };
  if (id) {
    const res = await query(
      'UPDATE albums SET title=$2, cover_path=COALESCE($3, cover_path) WHERE id=$1 AND site_id=$4',
      [id, title, fields.cover_path ?? null, site.id],
    );
    if (res.rowCount === 0) return { ok: false, error: 'Album not found.' };
    return { ok: true, id };
  }
  const slug = await newSlug('albums', title, site.id);
  const pos = await query<{ n: number }>('SELECT COALESCE(MAX(position)+1, 0) AS n FROM albums WHERE site_id=$1', [site.id]);
  const res = await query<{ id: string }>(
    'INSERT INTO albums (title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [title, slug, fields.cover_path ?? null, pos.rows[0].n, site.id],
  );
  return { ok: true, id: res.rows[0].id };
}

export async function deleteAlbum(site: Site, id: string): Promise<ContentResult> {
  // Deleting an album must not delete its tracks: album_tracks cascades, tracks remain.
  const res = await query('DELETE FROM albums WHERE id=$1 AND site_id=$2', [id, site.id]);
  if (res.rowCount === 0) return { ok: false, error: 'Album not found.' };
  await query("DELETE FROM homepage_features WHERE feature_type='album' AND ref_id=$1", [id]);
  return { ok: true, id };
}

export async function setAlbumTracks(site: Site, albumId: string, trackIds: string[]): Promise<ContentResult> {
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
  return { ok: true, id: albumId };
}

// ---------- Featured album (issue #14) ----------

/**
 * The admin-selected featured album for a site — a singular, persistent setting
 * (site_featured_albums), independent from the homepage_features spotlight list.
 * Null when unset or when the featured album was deleted (FK clears the pointer).
 */
export async function getFeaturedAlbumId(siteId: string): Promise<string | null> {
  const res = await query<{ album_id: string | null }>(
    'SELECT album_id FROM site_featured_albums WHERE site_id = $1',
    [siteId],
  );
  return res.rows[0]?.album_id ?? null;
}

/**
 * Set, change or clear the featured album. A non-null ID must be a well-formed UUID
 * naming an album owned by this site — cross-site/unknown IDs are a clean
 * "Album not found." (never a raw FK error). Null clears the setting.
 */
export async function setFeaturedAlbum(site: Site, albumId: string | null): Promise<ContentResult> {
  if (albumId === null) {
    await query('DELETE FROM site_featured_albums WHERE site_id = $1', [site.id]);
    return { ok: true };
  }
  if (!UUID_RE.test(albumId)) return { ok: false, error: 'Album not found.' };
  const owned = await query('SELECT 1 FROM albums WHERE id = $1 AND site_id = $2', [albumId, site.id]);
  if (!owned.rows[0]) return { ok: false, error: 'Album not found.' };
  await query(
    `INSERT INTO site_featured_albums (site_id, album_id) VALUES ($1, $2)
     ON CONFLICT (site_id) DO UPDATE SET album_id = EXCLUDED.album_id`,
    [site.id, albumId],
  );
  return { ok: true, id: albumId };
}

// ---------- Reads & serialization (content API) ----------

const TRACK_SELECT = `
  SELECT t.*, COALESCE(
    json_agg(json_build_object('id', a.id, 'name', a.name, 'slug', a.slug, 'image_path', a.image_path, 'bio', a.bio)
      ORDER BY ta.position) FILTER (WHERE a.id IS NOT NULL),
    '[]'
  ) AS artists
  FROM tracks t
  LEFT JOIN track_artists ta ON ta.track_id = t.id
  LEFT JOIN artists a ON a.id = ta.artist_id
`;

function mapTrack(row: Record<string, unknown>): TrackWithArtists {
  const t = row as unknown as TrackWithArtists;
  return { ...t, artists: (row.artists as Artist[]) || [] };
}

/* Object paths are storage-relative (bucket/site/file) — never filesystem paths. */
export function serializeTrack(t: TrackWithArtists, albums: { id: string; title: string; slug: string; position: number }[] = []) {
  return {
    id: t.id,
    title: t.title,
    genre: t.genre,
    description: t.description,
    lyrics: t.lyrics,
    youtube_id: t.youtube_id,
    duration_seconds: t.duration_seconds,
    file_size_bytes: t.file_size_bytes,
    play_count: t.play_count,
    audio_path: t.audio_path,
    image_path: t.image_path,
    image_url: getPublicImageUrl(t.image_path),
    stream_url: `/api/tracks/${t.id}/stream`,
    artists: (t.artists || []).map((a) => ({ id: a.id, name: a.name, slug: a.slug })),
    albums,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

export function serializeAlbum(a: Album & { track_count?: number }, tracks?: ReturnType<typeof serializeTrack>[]) {
  return {
    id: a.id,
    title: a.title,
    slug: a.slug,
    position: a.position,
    cover_path: a.cover_path,
    cover_url: getPublicImageUrl(a.cover_path),
    track_count: a.track_count ?? tracks?.length ?? 0,
    ...(tracks ? { tracks } : {}),
    created_at: a.created_at,
    updated_at: a.updated_at,
  };
}

async function trackAlbums(siteId: string, trackId: string) {
  const res = await query<{ id: string; title: string; slug: string; position: number }>(
    `SELECT al.id, al.title, al.slug, at.position
     FROM album_tracks at JOIN albums al ON al.id = at.album_id
     WHERE at.track_id = $1 AND al.site_id = $2
     ORDER BY al.position, al.title`,
    [trackId, siteId],
  );
  return res.rows;
}

export async function listAlbums(siteId: string) {
  const res = await query<Album & { track_count: number }>(
    `SELECT al.*, COUNT(at.track_id)::int AS track_count
     FROM albums al LEFT JOIN album_tracks at ON at.album_id = al.id
     WHERE al.site_id = $1
     GROUP BY al.id ORDER BY al.position, al.title`,
    [siteId],
  );
  return res.rows.map((a) => serializeAlbum(a));
}

/** Null when the album is missing or belongs to another site (isolation guarantee). */
export async function getAlbumDetail(siteId: string, albumId: string) {
  const res = await query<Album>('SELECT * FROM albums WHERE id = $1 AND site_id = $2', [albumId, siteId]);
  const album = res.rows[0];
  if (!album) return null;
  const tracks = await query(
    `${TRACK_SELECT} JOIN album_tracks at ON at.track_id = t.id WHERE at.album_id = $1 GROUP BY t.id, at.position ORDER BY at.position`,
    [album.id],
  );
  return serializeAlbum(album, tracks.rows.map((r) => serializeTrack(mapTrack(r))));
}

export interface TrackListOptions {
  limit?: number;
  offset?: number;
  search?: string;
}

export async function listTracks(siteId: string, opts: TrackListOptions = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const params: unknown[] = [siteId];
  let where = 'WHERE t.site_id = $1';
  if (opts.search?.trim()) {
    params.push(`%${opts.search.trim()}%`);
    where += ` AND t.title ILIKE $${params.length}`;
  }
  const total = await query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM tracks t ${where}`, params);
  params.push(limit, offset);
  const res = await query(
    `${TRACK_SELECT} ${where} GROUP BY t.id ORDER BY t.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const tracks = res.rows.map(mapTrack);
  const withAlbums = await Promise.all(
    tracks.map(async (t) => serializeTrack(t, await trackAlbums(siteId, t.id))),
  );
  return { tracks: withAlbums, total: total.rows[0].n, limit, offset };
}

/** Null when the track is missing or belongs to another site (isolation guarantee). */
export async function getTrackDetail(siteId: string, trackId: string) {
  const res = await query(`${TRACK_SELECT} WHERE t.id = $1 AND t.site_id = $2 GROUP BY t.id`, [trackId, siteId]);
  if (!res.rows[0]) return null;
  const track = mapTrack(res.rows[0]);
  return serializeTrack(track, await trackAlbums(siteId, trackId));
}
