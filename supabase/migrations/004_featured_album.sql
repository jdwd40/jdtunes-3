-- 004_featured_album.sql — per-site featured album setting (issue #14, idempotent, forward-only)
-- One row per site: the admin-selected album the public discography leads with.
-- Deliberately separate from homepage_features (which is an ordered, multi-row
-- spotlight list for tracks/artists/albums/playlists): this is a singular setting.
CREATE TABLE IF NOT EXISTS site_featured_albums (
  site_id UUID PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  -- Deleting the featured album clears the setting (row stays, album_id becomes NULL)
  -- rather than erroring or cascading into unrelated rows.
  album_id UUID REFERENCES albums(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_site_featured_albums_updated ON site_featured_albums;
CREATE TRIGGER trg_site_featured_albums_updated BEFORE UPDATE ON site_featured_albums
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
