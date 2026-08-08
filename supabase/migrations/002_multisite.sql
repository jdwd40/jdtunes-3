-- 002_multisite.sql — multi-site support (idempotent, forward-only)
-- One application serves multiple music sites (freqdom / kluv / delayvector).
-- Content is partitioned by sites.id; albums/tracks/artists/playlists/homepage_features
-- all carry site_id. comments/favourites/engagement inherit isolation via track FK.

-- ============================================================================
-- sites
-- ============================================================================
CREATE TABLE IF NOT EXISTS sites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  logo_url TEXT,
  description TEXT,
  theme_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- theme_config keys (all optional, snake_case):
--   accent, accent_hover, accent_light, accent_contrast  (hex colours)
--   bg, bg_elev, bg_elev2                                (hex colours)
--   hero_kicker, hero_title, hero_subtitle               (homepage hero text)
--   logo_path, favicon_path                              (storage object paths)
INSERT INTO sites (slug, domain, name, description, theme_config) VALUES
  ('freqdom', 'freqdom.com', 'Freqdom',
   'Freqdom Player — self-hosted music for original tracks, albums and curated playlists.',
   '{"hero_kicker":"Freqdom Player","hero_title":"Original music, on your own frequency.","hero_subtitle":"Albums, tracks and curated playlists — streamed straight from the Freqdom library."}'),
  ('kluv', 'k-luv.com', 'K-LUV',
   'K-LUV — polished, glamorous pop music.',
   '{"accent":"#ff6fb5","accent_hover":"#ff9dcb","accent_light":"#ffc2de","accent_contrast":"#3b0a22","bg":"#17121d","bg_elev":"#231a2b","bg_elev2":"#2d2337","hero_kicker":"K-LUV","hero_title":"Polished pop, straight from K-LUV.","hero_subtitle":"Albums and tracks from the K-LUV library."}'),
  ('delayvector', 'delayvector.com', 'Delay Vector',
   'Delay Vector — electronic transmissions.',
   '{"accent":"#22d3ee","accent_hover":"#67e8f9","accent_light":"#a5f3fc","accent_contrast":"#083344","bg":"#0a0b0e","bg_elev":"#121419","bg_elev2":"#181b21","hero_kicker":"Delay Vector","hero_title":"Electronic signals from the Delay Vector.","hero_subtitle":"Albums and tracks from the Delay Vector library."}')
ON CONFLICT (slug) DO NOTHING;

DROP TRIGGER IF EXISTS trg_sites_updated ON sites;
CREATE TRIGGER trg_sites_updated BEFORE UPDATE ON sites FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "public_read_sites" ON sites;
CREATE POLICY "public_read_sites" ON sites FOR SELECT USING (is_active);

-- ============================================================================
-- site_id columns
-- ============================================================================
ALTER TABLE albums ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES sites(id);
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES sites(id);
ALTER TABLE artists ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES sites(id);
ALTER TABLE playlists ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES sites(id);
ALTER TABLE homepage_features ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES sites(id);

-- ============================================================================
-- Backfill: everything existing belongs to freqdom
-- ============================================================================
UPDATE albums SET site_id = (SELECT id FROM sites WHERE slug = 'freqdom') WHERE site_id IS NULL;

-- tracks inherit from album membership where possible, else default site
UPDATE tracks t SET site_id = sub.site_id
FROM (
  SELECT DISTINCT at.track_id, a.site_id
  FROM album_tracks at JOIN albums a ON a.id = at.album_id
  WHERE a.site_id IS NOT NULL
) sub
WHERE t.id = sub.track_id AND t.site_id IS NULL;
UPDATE tracks SET site_id = (SELECT id FROM sites WHERE slug = 'freqdom') WHERE site_id IS NULL;

-- artists inherit from their tracks, else default site
UPDATE artists ar SET site_id = sub.site_id
FROM (
  SELECT DISTINCT ta.artist_id, t.site_id
  FROM track_artists ta JOIN tracks t ON t.id = ta.track_id
  WHERE t.site_id IS NOT NULL
) sub
WHERE ar.id = sub.artist_id AND ar.site_id IS NULL;
UPDATE artists SET site_id = (SELECT id FROM sites WHERE slug = 'freqdom') WHERE site_id IS NULL;

UPDATE playlists SET site_id = (SELECT id FROM sites WHERE slug = 'freqdom') WHERE site_id IS NULL;
UPDATE homepage_features SET site_id = (SELECT id FROM sites WHERE slug = 'freqdom') WHERE site_id IS NULL;

-- ============================================================================
-- NOT NULL enforcement
-- ============================================================================
ALTER TABLE albums ALTER COLUMN site_id SET NOT NULL;
ALTER TABLE tracks ALTER COLUMN site_id SET NOT NULL;
ALTER TABLE artists ALTER COLUMN site_id SET NOT NULL;
ALTER TABLE playlists ALTER COLUMN site_id SET NOT NULL;
ALTER TABLE homepage_features ALTER COLUMN site_id SET NOT NULL;

-- ============================================================================
-- Slugs are unique per site (not globally)
-- ============================================================================
ALTER TABLE albums DROP CONSTRAINT IF EXISTS albums_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS albums_site_slug ON albums (site_id, slug);

ALTER TABLE artists DROP CONSTRAINT IF EXISTS artists_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS artists_site_slug ON artists (site_id, slug);

ALTER TABLE playlists DROP CONSTRAINT IF EXISTS playlists_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS playlists_site_slug ON playlists (site_id, slug);

DROP INDEX IF EXISTS homepage_features_type_ref;
CREATE UNIQUE INDEX IF NOT EXISTS homepage_features_site_type_ref ON homepage_features (site_id, feature_type, ref_id);

-- ============================================================================
-- Site scoping indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS albums_site_idx ON albums (site_id, position);
CREATE INDEX IF NOT EXISTS tracks_site_idx ON tracks (site_id, created_at DESC);
CREATE INDEX IF NOT EXISTS artists_site_idx ON artists (site_id);
CREATE INDEX IF NOT EXISTS playlists_site_idx ON playlists (site_id, position);
CREATE INDEX IF NOT EXISTS homepage_features_site_idx ON homepage_features (site_id, position);

-- ============================================================================
-- Same-site referential integrity: rows may only be linked within one site
-- ============================================================================
CREATE OR REPLACE FUNCTION assert_album_track_same_site()
RETURNS TRIGGER AS $$
DECLARE
  a_site UUID;
  t_site UUID;
BEGIN
  SELECT site_id INTO a_site FROM albums WHERE id = NEW.album_id;
  SELECT site_id INTO t_site FROM tracks WHERE id = NEW.track_id;
  IF a_site IS NULL OR t_site IS NULL OR a_site <> t_site THEN
    RAISE EXCEPTION 'album_tracks site mismatch: album % (site %) vs track % (site %)',
      NEW.album_id, a_site, NEW.track_id, t_site;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_album_tracks_same_site ON album_tracks;
CREATE TRIGGER trg_album_tracks_same_site
  BEFORE INSERT OR UPDATE ON album_tracks
  FOR EACH ROW EXECUTE FUNCTION assert_album_track_same_site();

CREATE OR REPLACE FUNCTION assert_playlist_track_same_site()
RETURNS TRIGGER AS $$
DECLARE
  p_site UUID;
  t_site UUID;
BEGIN
  SELECT site_id INTO p_site FROM playlists WHERE id = NEW.playlist_id;
  SELECT site_id INTO t_site FROM tracks WHERE id = NEW.track_id;
  IF p_site IS NULL OR t_site IS NULL OR p_site <> t_site THEN
    RAISE EXCEPTION 'playlist_tracks site mismatch: playlist % (site %) vs track % (site %)',
      NEW.playlist_id, p_site, NEW.track_id, t_site;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_playlist_tracks_same_site ON playlist_tracks;
CREATE TRIGGER trg_playlist_tracks_same_site
  BEFORE INSERT OR UPDATE ON playlist_tracks
  FOR EACH ROW EXECUTE FUNCTION assert_playlist_track_same_site();

CREATE OR REPLACE FUNCTION assert_track_artist_same_site()
RETURNS TRIGGER AS $$
DECLARE
  a_site UUID;
  t_site UUID;
BEGIN
  SELECT site_id INTO a_site FROM artists WHERE id = NEW.artist_id;
  SELECT site_id INTO t_site FROM tracks WHERE id = NEW.track_id;
  IF a_site IS NULL OR t_site IS NULL OR a_site <> t_site THEN
    RAISE EXCEPTION 'track_artists site mismatch: artist % (site %) vs track % (site %)',
      NEW.artist_id, a_site, NEW.track_id, t_site;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_track_artists_same_site ON track_artists;
CREATE TRIGGER trg_track_artists_same_site
  BEFORE INSERT OR UPDATE ON track_artists
  FOR EACH ROW EXECUTE FUNCTION assert_track_artist_same_site();
