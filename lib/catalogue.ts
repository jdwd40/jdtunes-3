// Catalogue query helpers (server-side). Every public getter is scoped to a site_id —
// this is the multi-site isolation guarantee (a wrong-site id/slug returns null/empty, never
// another site's row).
import { query } from './db';
import { getPublicImageUrl } from './storage';
import type {
  Album,
  AlbumWithTracks,
  Artist,
  Comment,
  HomepageFeature,
  Playlist,
  PlaylistWithTracks,
  TrackWithArtists,
} from './types';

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

export async function getLatestTracks(siteId: string, limit = 12): Promise<TrackWithArtists[]> {
  const res = await query(
    `${TRACK_SELECT} WHERE t.site_id = $1 GROUP BY t.id ORDER BY t.created_at DESC LIMIT $2`,
    [siteId, limit],
  );
  return res.rows.map(mapTrack);
}

/** Returns null when the track belongs to another site — this is the isolation guarantee. */
export async function getTrackById(siteId: string, id: string): Promise<TrackWithArtists | null> {
  const res = await query(`${TRACK_SELECT} WHERE t.id = $1 AND t.site_id = $2 GROUP BY t.id`, [id, siteId]);
  return res.rows[0] ? mapTrack(res.rows[0]) : null;
}

export async function searchCatalogue(siteId: string, q: string): Promise<{ tracks: TrackWithArtists[]; artists: Artist[] }> {
  const like = `%${q}%`;
  const tracks = await query(
    `${TRACK_SELECT} WHERE t.site_id = $1 AND t.title ILIKE $2 GROUP BY t.id ORDER BY t.play_count DESC, t.created_at DESC LIMIT 30`,
    [siteId, like],
  );
  const artists = await query<Artist>(
    'SELECT * FROM artists WHERE site_id = $1 AND name ILIKE $2 ORDER BY name LIMIT 20',
    [siteId, like],
  );
  return { tracks: tracks.rows.map(mapTrack), artists: artists.rows };
}

export async function getArtistBySlug(siteId: string, slug: string): Promise<Artist | null> {
  const res = await query<Artist>('SELECT * FROM artists WHERE slug = $1 AND site_id = $2', [slug, siteId]);
  return res.rows[0] || null;
}

export async function getTracksByArtist(siteId: string, artistId: string): Promise<TrackWithArtists[]> {
  const res = await query(
    `${TRACK_SELECT} WHERE t.site_id = $1 AND EXISTS (SELECT 1 FROM track_artists x WHERE x.track_id = t.id AND x.artist_id = $2)
     GROUP BY t.id ORDER BY t.created_at DESC`,
    [siteId, artistId],
  );
  return res.rows.map(mapTrack);
}

export async function getAlbumsByArtist(siteId: string, artistId: string): Promise<Album[]> {
  const res = await query<Album>(
    `SELECT DISTINCT al.* FROM albums al
     JOIN album_tracks at ON at.album_id = al.id
     JOIN track_artists ta ON ta.track_id = at.track_id
     WHERE ta.artist_id = $1 AND al.site_id = $2 ORDER BY al.position, al.title`,
    [artistId, siteId],
  );
  return res.rows;
}

export async function getAlbumBySlug(siteId: string, slug: string): Promise<AlbumWithTracks | null> {
  const res = await query<Album>('SELECT * FROM albums WHERE slug = $1 AND site_id = $2', [slug, siteId]);
  const album = res.rows[0];
  if (!album) return null;
  const tracks = await query(
    `${TRACK_SELECT} JOIN album_tracks at ON at.track_id = t.id WHERE at.album_id = $1 GROUP BY t.id, at.position ORDER BY at.position`,
    [album.id],
  );
  return { ...album, tracks: tracks.rows.map(mapTrack) };
}

export async function getAllAlbums(siteId: string): Promise<Album[]> {
  const res = await query<Album>('SELECT * FROM albums WHERE site_id = $1 ORDER BY position, title', [siteId]);
  return res.rows;
}

/** Distinct artist names across a set of tracks, in first-appearance order. */
export function artistNamesFromTracks(tracks: { artists: { name: string }[] }[]): string {
  const names: string[] = [];
  for (const t of tracks) {
    for (const a of t.artists || []) {
      if (a?.name && !names.includes(a.name)) names.push(a.name);
    }
  }
  if (names.length === 0) return '';
  if (names.length <= 2) return names.join(', ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

/** An album plus everything the browse grid needs, including a ready-to-play queue. */
export interface BrowseAlbum {
  id: string;
  title: string;
  slug: string;
  coverUrl: string | null;
  artistNames: string;
  trackCount: number;
  durationSeconds: number;
  tracks: QueueTrack[];
}

/**
 * All albums with track counts, artist names and playable queues, in two queries
 * (no per-album round trip) so "Play album" can start without a second fetch.
 */
export async function getAlbumsForBrowse(siteId: string): Promise<BrowseAlbum[]> {
  const albums = await getAllAlbums(siteId);
  if (albums.length === 0) return [];

  const res = await query(
    `SELECT at.album_id, at.position AS album_position, t.*, COALESCE(
       json_agg(json_build_object('id', a.id, 'name', a.name, 'slug', a.slug, 'image_path', a.image_path, 'bio', a.bio)
         ORDER BY ta.position) FILTER (WHERE a.id IS NOT NULL),
       '[]'
     ) AS artists
     FROM album_tracks at
     JOIN albums al ON al.id = at.album_id
     JOIN tracks t ON t.id = at.track_id
     LEFT JOIN track_artists ta ON ta.track_id = t.id
     LEFT JOIN artists a ON a.id = ta.artist_id
     WHERE al.site_id = $1
     GROUP BY at.album_id, at.position, t.id
     ORDER BY at.album_id, at.position`,
    [siteId],
  );

  const byAlbum = new Map<string, TrackWithArtists[]>();
  for (const row of res.rows) {
    const albumId = (row as { album_id: string }).album_id;
    const list = byAlbum.get(albumId);
    if (list) list.push(mapTrack(row));
    else byAlbum.set(albumId, [mapTrack(row)]);
  }

  return albums.map((al) => {
    const tracks = byAlbum.get(al.id) || [];
    return {
      id: al.id,
      title: al.title,
      slug: al.slug,
      coverUrl: getPublicImageUrl(al.cover_path),
      artistNames: artistNamesFromTracks(tracks),
      trackCount: tracks.length,
      durationSeconds: tracks.reduce((s, t) => s + (t.duration_seconds || 0), 0),
      tracks: tracks.map(toQueueTrack),
    };
  });
}

export async function getPlaylistBySlug(siteId: string, slug: string): Promise<PlaylistWithTracks | null> {
  const res = await query<Playlist>('SELECT * FROM playlists WHERE slug = $1 AND site_id = $2', [slug, siteId]);
  const playlist = res.rows[0];
  if (!playlist) return null;
  const tracks = await query(
    `${TRACK_SELECT} JOIN playlist_tracks pt ON pt.track_id = t.id WHERE pt.playlist_id = $1 GROUP BY t.id, pt.position ORDER BY pt.position`,
    [playlist.id],
  );
  return { ...playlist, tracks: tracks.rows.map(mapTrack) };
}

export async function getAllPlaylists(siteId: string): Promise<Playlist[]> {
  const res = await query<Playlist>('SELECT * FROM playlists WHERE site_id = $1 ORDER BY position, title', [siteId]);
  return res.rows;
}

export interface HomepageData {
  tracks: TrackWithArtists[];
  artists: Artist[];
  albums: Album[];
  playlists: Playlist[];
}

export async function getHomepageFeatures(siteId: string): Promise<HomepageData> {
  const res = await query<HomepageFeature>('SELECT * FROM homepage_features WHERE site_id = $1 ORDER BY position', [siteId]);
  const data: HomepageData = { tracks: [], artists: [], albums: [], playlists: [] };
  for (const f of res.rows) {
    if (f.feature_type === 'track') {
      const t = await getTrackById(siteId, f.ref_id);
      if (t) data.tracks.push(t);
    } else if (f.feature_type === 'artist') {
      const r = await query<Artist>('SELECT * FROM artists WHERE id = $1 AND site_id = $2', [f.ref_id, siteId]);
      if (r.rows[0]) data.artists.push(r.rows[0]);
    } else if (f.feature_type === 'album') {
      const r = await query<Album>('SELECT * FROM albums WHERE id = $1 AND site_id = $2', [f.ref_id, siteId]);
      if (r.rows[0]) data.albums.push(r.rows[0]);
    } else if (f.feature_type === 'playlist') {
      const r = await query<Playlist>('SELECT * FROM playlists WHERE id = $1 AND site_id = $2', [f.ref_id, siteId]);
      if (r.rows[0]) data.playlists.push(r.rows[0]);
    }
  }
  return data;
}

export interface CommentWithUser extends Comment {
  user_email: string | null;
  has_open_report: boolean;
}

/** Track-scoped already (comments have no site column); callers must only pass in-site tracks. */
export async function getCommentsForTrack(trackId: string, includeReported: boolean): Promise<CommentWithUser[]> {
  const res = await query<CommentWithUser>(
    `SELECT c.*, p.email AS user_email,
       EXISTS (SELECT 1 FROM comment_reports r WHERE r.comment_id = c.id AND r.resolved_at IS NULL) AS has_open_report
     FROM comments c LEFT JOIN profiles p ON p.id = c.user_id
     WHERE c.track_id = $1 AND NOT c.is_deleted
       AND ($2::boolean OR NOT EXISTS (SELECT 1 FROM comment_reports r WHERE r.comment_id = c.id AND r.resolved_at IS NULL))
     ORDER BY c.created_at ASC`,
    [trackId, includeReported],
  );
  return res.rows;
}

export async function getFavouriteTrackIds(userId: string): Promise<string[]> {
  const res = await query<{ track_id: string }>('SELECT track_id FROM favourites WHERE user_id = $1', [userId]);
  return res.rows.map((r) => r.track_id);
}

export async function getFavouriteTracks(siteId: string, userId: string): Promise<TrackWithArtists[]> {
  const res = await query(
    `${TRACK_SELECT} JOIN favourites f ON f.track_id = t.id WHERE f.user_id = $1 AND t.site_id = $2 GROUP BY t.id, f.created_at ORDER BY f.created_at DESC`,
    [userId, siteId],
  );
  return res.rows.map(mapTrack);
}

/** Serialize a track for the client player (public URLs only, no storage internals). */
export function toQueueTrack(t: TrackWithArtists) {
  return {
    id: t.id,
    title: t.title,
    artists: t.artists.map((a) => ({ name: a.name, slug: a.slug })),
    imageUrl: getPublicImageUrl(t.image_path),
    streamUrl: `/api/tracks/${t.id}/stream`,
    durationSeconds: t.duration_seconds,
  };
}

export type QueueTrack = ReturnType<typeof toQueueTrack>;
