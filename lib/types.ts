// Core domain types for Freqdom Player (Supabase compatible schema)

export type UUID = string;

export interface SiteThemeConfig {
  accent?: string;
  accent_hover?: string;
  accent_light?: string;
  accent_contrast?: string;
  bg?: string;
  bg_elev?: string;
  bg_elev2?: string;
  hero_kicker?: string;
  hero_title?: string;
  hero_subtitle?: string;
  logo_path?: string;
  favicon_path?: string;
}

export interface Site {
  id: UUID;
  slug: string;
  domain: string;
  name: string;
  logo_url: string | null;
  description: string | null;
  theme_config: SiteThemeConfig;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: UUID; // matches auth.users.id
  email: string;
  role: 'listener' | 'admin';
  disabled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Artist {
  id: UUID;
  site_id: UUID;
  name: string;
  slug: string;
  image_path: string | null;
  bio: string | null;
  created_at: string;
  updated_at: string;
}

export interface Track {
  id: UUID;
  site_id: UUID;
  title: string;
  audio_path: string; // e.g. jdtunes-audio/<id>.mp3
  image_path: string; // jdtunes-images/<id>.jpg or similar
  genre: string | null;
  lyrics: string | null;
  description: string | null;
  youtube_id: string | null;
  duration_seconds: number;
  file_size_bytes: number;
  play_count: number;
  favourite_count: number;
  download_count: number;
  created_at: string;
  updated_at: string;
}

export interface TrackArtist {
  track_id: UUID;
  artist_id: UUID;
  position: number; // for display order of artists on track
}

export interface Album {
  id: UUID;
  site_id: UUID;
  title: string;
  slug: string;
  cover_path: string | null;
  position: number; // manual sort for listings
  created_at: string;
  updated_at: string;
}

export interface AlbumTrack {
  album_id: UUID;
  track_id: UUID;
  position: number;
}

export interface Playlist {
  id: UUID;
  site_id: UUID;
  title: string;
  slug: string;
  cover_path: string | null;
  position: number;
  featured: boolean;
  created_at: string;
  updated_at: string;
}

export interface PlaylistTrack {
  playlist_id: UUID;
  track_id: UUID;
  position: number;
}

export interface HomepageFeature {
  id: UUID;
  site_id: UUID;
  feature_type: 'track' | 'artist' | 'album' | 'playlist';
  ref_id: UUID;
  position: number;
  created_at: string;
}

export interface Favourite {
  user_id: UUID;
  track_id: UUID;
  created_at: string;
}

export interface Comment {
  id: UUID;
  track_id: UUID;
  user_id: UUID;
  body: string;
  created_at: string;
  updated_at: string;
  is_reported: boolean; // derived or flag
}

export interface CommentReport {
  id: UUID;
  comment_id: UUID;
  reporter_id: UUID;
  reason: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: UUID | null;
  action: 'restore' | 'delete' | null;
}

export interface Invitation {
  id: UUID;
  email: string;
  token_digest: string;
  expires_at: string;
  created_by: UUID; // admin
  used_at: string | null;
  created_at: string;
}

// For player / UI
export interface TrackWithArtists extends Track {
  artists: Artist[];
}

export interface AlbumWithTracks extends Album {
  tracks: TrackWithArtists[];
}

export interface PlaylistWithTracks extends Playlist {
  tracks: TrackWithArtists[];
}

export type PublicTrack = TrackWithArtists;

export type PlayEvent = {
  track_id: UUID;
  played_at: string;
  // client fingerprint for dedupe not stored
};

export type DownloadEvent = {
  track_id: UUID;
  downloaded_at: string;
};
