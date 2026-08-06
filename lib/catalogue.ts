// Catalogue query helpers (server-side).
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

export async function getLatestTracks(limit = 12): Promise<TrackWithArtists[]> {
  const res = await query(`${TRACK_SELECT} GROUP BY t.id ORDER BY t.created_at DESC LIMIT $1`, [limit]);
  return res.rows.map(mapTrack);
}

export async function getTrackById(id: string): Promise<TrackWithArtists | null> {
  const res = await query(`${TRACK_SELECT} WHERE t.id = $1 GROUP BY t.id`, [id]);
  return res.rows[0] ? mapTrack(res.rows[0]) : null;
}

export async function searchCatalogue(q: string): Promise<{ tracks: TrackWithArtists[]; artists: Artist[] }> {
  const like = `%${q}%`;
  const tracks = await query(
    `${TRACK_SELECT} WHERE t.title ILIKE $1 GROUP BY t.id ORDER BY t.play_count DESC, t.created_at DESC LIMIT 30`,
    [like],
  );
  const artists = await query<Artist>(
    'SELECT * FROM artists WHERE name ILIKE $1 ORDER BY name LIMIT 20',
    [like],
  );
  return { tracks: tracks.rows.map(mapTrack), artists: artists.rows };
}

export async function getArtistBySlug(slug: string): Promise<Artist | null> {
  const res = await query<Artist>('SELECT * FROM artists WHERE slug = $1', [slug]);
  return res.rows[0] || null;
}

export async function getTracksByArtist(artistId: string): Promise<TrackWithArtists[]> {
  const res = await query(
    `${TRACK_SELECT} WHERE EXISTS (SELECT 1 FROM track_artists x WHERE x.track_id = t.id AND x.artist_id = $1)
     GROUP BY t.id ORDER BY t.created_at DESC`,
    [artistId],
  );
  return res.rows.map(mapTrack);
}

export async function getAlbumsByArtist(artistId: string): Promise<Album[]> {
  const res = await query<Album>(
    `SELECT DISTINCT al.* FROM albums al
     JOIN album_tracks at ON at.album_id = al.id
     JOIN track_artists ta ON ta.track_id = at.track_id
     WHERE ta.artist_id = $1 ORDER BY al.position, al.title`,
    [artistId],
  );
  return res.rows;
}

export async function getAlbumBySlug(slug: string): Promise<AlbumWithTracks | null> {
  const res = await query<Album>('SELECT * FROM albums WHERE slug = $1', [slug]);
  const album = res.rows[0];
  if (!album) return null;
  const tracks = await query(
    `${TRACK_SELECT} JOIN album_tracks at ON at.track_id = t.id WHERE at.album_id = $1 GROUP BY t.id, at.position ORDER BY at.position`,
    [album.id],
  );
  return { ...album, tracks: tracks.rows.map(mapTrack) };
}

export async function getAllAlbums(): Promise<Album[]> {
  const res = await query<Album>('SELECT * FROM albums ORDER BY position, title');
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
export async function getAlbumsForBrowse(): Promise<BrowseAlbum[]> {
  const albums = await getAllAlbums();
  if (albums.length === 0) return [];

  const res = await query(
    `SELECT at.album_id, at.position AS album_position, t.*, COALESCE(
       json_agg(json_build_object('id', a.id, 'name', a.name, 'slug', a.slug, 'image_path', a.image_path, 'bio', a.bio)
         ORDER BY ta.position) FILTER (WHERE a.id IS NOT NULL),
       '[]'
     ) AS artists
     FROM album_tracks at
     JOIN tracks t ON t.id = at.track_id
     LEFT JOIN track_artists ta ON ta.track_id = t.id
     LEFT JOIN artists a ON a.id = ta.artist_id
     GROUP BY at.album_id, at.position, t.id
     ORDER BY at.album_id, at.position`,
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

export async function getPlaylistBySlug(slug: string): Promise<PlaylistWithTracks | null> {
  const res = await query<Playlist>('SELECT * FROM playlists WHERE slug = $1', [slug]);
  const playlist = res.rows[0];
  if (!playlist) return null;
  const tracks = await query(
    `${TRACK_SELECT} JOIN playlist_tracks pt ON pt.track_id = t.id WHERE pt.playlist_id = $1 GROUP BY t.id, pt.position ORDER BY pt.position`,
    [playlist.id],
  );
  return { ...playlist, tracks: tracks.rows.map(mapTrack) };
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  const res = await query<Playlist>('SELECT * FROM playlists ORDER BY position, title');
  return res.rows;
}

export interface HomepageData {
  tracks: TrackWithArtists[];
  artists: Artist[];
  albums: Album[];
  playlists: Playlist[];
}

export async function getHomepageFeatures(): Promise<HomepageData> {
  const res = await query<HomepageFeature>('SELECT * FROM homepage_features ORDER BY position');
  const data: HomepageData = { tracks: [], artists: [], albums: [], playlists: [] };
  for (const f of res.rows) {
    if (f.feature_type === 'track') {
      const t = await getTrackById(f.ref_id);
      if (t) data.tracks.push(t);
    } else if (f.feature_type === 'artist') {
      const r = await query<Artist>('SELECT * FROM artists WHERE id = $1', [f.ref_id]);
      if (r.rows[0]) data.artists.push(r.rows[0]);
    } else if (f.feature_type === 'album') {
      const r = await query<Album>('SELECT * FROM albums WHERE id = $1', [f.ref_id]);
      if (r.rows[0]) data.albums.push(r.rows[0]);
    } else if (f.feature_type === 'playlist') {
      const r = await query<Playlist>('SELECT * FROM playlists WHERE id = $1', [f.ref_id]);
      if (r.rows[0]) data.playlists.push(r.rows[0]);
    }
  }
  return data;
}

export interface CommentWithUser extends Comment {
  user_email: string | null;
  has_open_report: boolean;
}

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

export async function getFavouriteTracks(userId: string): Promise<TrackWithArtists[]> {
  const res = await query(
    `${TRACK_SELECT} JOIN favourites f ON f.track_id = t.id WHERE f.user_id = $1 GROUP BY t.id, f.created_at ORDER BY f.created_at DESC`,
    [userId],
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
