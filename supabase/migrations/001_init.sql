-- JDTunes 3 initial schema + RLS (forward-only migration)
-- Compatible with Supabase Postgres. Run via psql or supabase db push for cutover.
-- For local test: psql -d jdtunes_test -f this file

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Profiles (links to auth.users in full Supabase; here we store minimal)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'listener' CHECK (role IN ('listener', 'admin')),
  disabled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Artists
CREATE TABLE IF NOT EXISTS artists (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  image_path TEXT,
  bio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Tracks (core)
CREATE TABLE IF NOT EXISTS tracks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  audio_path TEXT NOT NULL, -- e.g. jdtunes-audio/xxx.mp3
  image_path TEXT NOT NULL, -- e.g. jdtunes-images/xxx.jpg
  genre TEXT,
  lyrics TEXT,
  description TEXT,
  youtube_id TEXT, -- validated 11 char or null
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  file_size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (file_size_bytes > 0 AND file_size_bytes <= 52428800),
  play_count INTEGER NOT NULL DEFAULT 0,
  favourite_count INTEGER NOT NULL DEFAULT 0,
  download_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Track <-> Artists (ordered collaborations)
CREATE TABLE IF NOT EXISTS track_artists (
  track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  artist_id UUID NOT NULL REFERENCES artists(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (track_id, artist_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS track_artists_track_pos ON track_artists (track_id, position);

-- Albums
CREATE TABLE IF NOT EXISTS albums (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  cover_path TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Album tracks (ordered membership, tracks can be in >1 album)
CREATE TABLE IF NOT EXISTS album_tracks (
  album_id UUID NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (album_id, track_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS album_tracks_album_pos ON album_tracks (album_id, position);

-- Playlists (admin only)
CREATE TABLE IF NOT EXISTS playlists (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  cover_path TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id UUID NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (playlist_id, track_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS playlist_tracks_playlist_pos ON playlist_tracks (playlist_id, position);

-- Homepage manual features
CREATE TABLE IF NOT EXISTS homepage_features (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  feature_type TEXT NOT NULL CHECK (feature_type IN ('track','artist','album','playlist')),
  ref_id UUID NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS homepage_features_type_ref ON homepage_features (feature_type, ref_id);
CREATE INDEX IF NOT EXISTS homepage_features_pos ON homepage_features (position);

-- Favourites (listener only)
CREATE TABLE IF NOT EXISTS favourites (
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, track_id)
);

-- Comments (flat)
CREATE TABLE IF NOT EXISTS comments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL, -- keep comment if user deleted, anonymised
  body TEXT NOT NULL CHECK (char_length(btrim(body)) > 0 AND char_length(body) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

-- Reports on comments
CREATE TABLE IF NOT EXISTS comment_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES profiles(id),
  action TEXT CHECK (action IN ('restore','delete') OR action IS NULL)
);

-- Invitations (single use, digest only)
CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT NOT NULL,
  token_digest TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS invitations_email_idx ON invitations (email);
CREATE INDEX IF NOT EXISTS invitations_expires_idx ON invitations (expires_at);

-- Engagement for recent activity (privacy bounded, no PII in aggregates beyond counts)
CREATE TABLE IF NOT EXISTS engagement_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_type TEXT NOT NULL CHECK (event_type IN ('play','favourite','download')),
  track_id UUID NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  -- user_id omitted for privacy on plays/downloads; only for fav which is user specific but aggregate
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- fingerprint hash for dedupe window (not reversible)
  dedupe_hash TEXT
);
CREATE INDEX IF NOT EXISTS engagement_events_track_time ON engagement_events (track_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS engagement_events_type_time ON engagement_events (event_type, occurred_at DESC);

-- Update triggers for updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_updated ON profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS trg_artists_updated ON artists;
CREATE TRIGGER trg_artists_updated BEFORE UPDATE ON artists FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS trg_tracks_updated ON tracks;
CREATE TRIGGER trg_tracks_updated BEFORE UPDATE ON tracks FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS trg_albums_updated ON albums;
CREATE TRIGGER trg_albums_updated BEFORE UPDATE ON albums FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS trg_playlists_updated ON playlists;
CREATE TRIGGER trg_playlists_updated BEFORE UPDATE ON playlists FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER IF EXISTS trg_comments_updated ON comments;
CREATE TRIGGER trg_comments_updated BEFORE UPDATE ON comments FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Indexes for performance
CREATE INDEX IF NOT EXISTS tracks_created_desc ON tracks (created_at DESC);
CREATE INDEX IF NOT EXISTS tracks_title_idx ON tracks USING gin (to_tsvector('english', title));
CREATE INDEX IF NOT EXISTS artists_name_idx ON artists USING gin (to_tsvector('english', name));
CREATE INDEX IF NOT EXISTS albums_position_idx ON albums (position);
CREATE INDEX IF NOT EXISTS playlists_position_idx ON playlists (position, featured);
CREATE INDEX IF NOT EXISTS album_tracks_track_idx ON album_tracks (track_id);
CREATE INDEX IF NOT EXISTS playlist_tracks_track_idx ON playlist_tracks (track_id);
CREATE INDEX IF NOT EXISTS favourites_user_idx ON favourites (user_id);
CREATE INDEX IF NOT EXISTS comments_track_time ON comments (track_id, created_at DESC) WHERE NOT is_deleted;
CREATE INDEX IF NOT EXISTS comment_reports_open ON comment_reports (created_at DESC) WHERE resolved_at IS NULL;

-- RLS policies (will be enforced in full Supabase; here for documentation + test simulation)
-- Enable RLS on tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE homepage_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE comment_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE track_artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE album_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE playlist_tracks ENABLE ROW LEVEL SECURITY;

-- Public read policies (guests + listeners)
DROP POLICY IF EXISTS "public_read_artists" ON artists;
CREATE POLICY "public_read_artists" ON artists FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_tracks" ON tracks;
CREATE POLICY "public_read_tracks" ON tracks FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_albums" ON albums;
CREATE POLICY "public_read_albums" ON albums FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_playlists" ON playlists;
CREATE POLICY "public_read_playlists" ON playlists FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_album_tracks" ON album_tracks;
CREATE POLICY "public_read_album_tracks" ON album_tracks FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_playlist_tracks" ON playlist_tracks;
CREATE POLICY "public_read_playlist_tracks" ON playlist_tracks FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_track_artists" ON track_artists;
CREATE POLICY "public_read_track_artists" ON track_artists FOR SELECT USING (true);
DROP POLICY IF EXISTS "public_read_homepage" ON homepage_features;
CREATE POLICY "public_read_homepage" ON homepage_features FOR SELECT USING (true);
-- Comments: public sees non-deleted, non-reported-unresolved comments only.
DROP POLICY IF EXISTS "public_read_comments" ON comments;
CREATE POLICY "public_read_comments" ON comments FOR SELECT USING (
  NOT is_deleted
  AND NOT EXISTS (SELECT 1 FROM comment_reports r WHERE r.comment_id = comments.id AND r.resolved_at IS NULL)
);

-- Listeners can read own profile
DROP POLICY IF EXISTS "listener_own_profile" ON profiles;
CREATE POLICY "listener_own_profile" ON profiles FOR SELECT USING (auth.uid() = id);

-- Listeners manage own favs
DROP POLICY IF EXISTS "listener_manage_favs" ON favourites;
CREATE POLICY "listener_manage_favs" ON favourites FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Listeners manage own comments
DROP POLICY IF EXISTS "listener_own_comments" ON comments;
CREATE POLICY "listener_own_comments" ON comments FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "listener_create_reports" ON comment_reports;
CREATE POLICY "listener_create_reports" ON comment_reports FOR INSERT WITH CHECK (auth.uid() = reporter_id);

-- Admin only policies (role based, enforced in app + RLS with is_admin())
-- Note: in Supabase, use a security definer function or jwt claim for admin.
-- For now policies are permissive for demo; full hardening in app layer and SQL tests.

-- Example admin policy stub (real uses a function is_admin())
-- CREATE POLICY "admin_all_tracks" ON tracks FOR ALL TO authenticated USING ( (SELECT role FROM profiles WHERE id = auth.uid()) = 'admin' );

-- For full Supabase cutover add:
-- GRANT usage etc, but in app we use service role for admin ops.

-- Helper functions (definer security for privileged)
CREATE OR REPLACE FUNCTION is_admin(user_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = user_id AND role = 'admin' AND disabled_at IS NULL);
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Increment play count safely (with dedupe window handled in app)
CREATE OR REPLACE FUNCTION increment_play_count(p_track_id UUID)
RETURNS void AS $$
  UPDATE tracks SET play_count = play_count + 1, updated_at = NOW() WHERE id = p_track_id;
$$ LANGUAGE sql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION increment_download_count(p_track_id UUID)
RETURNS void AS $$
  UPDATE tracks SET download_count = download_count + 1, updated_at = NOW() WHERE id = p_track_id;
$$ LANGUAGE sql SECURITY DEFINER;

-- For storage usage later RPC
-- Add more as needed.

-- Initial admin seed note: run after first profile creation or via admin script.
-- Do not hardcode secrets.
COMMENT ON TABLE profiles IS 'One admin enforced operationally via app + RLS. No self promotion.';
