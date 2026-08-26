# JDTunes 3

JDTunes 3 is a self-hosted music-streaming website for publishing original music, arranging albums and curated playlists, embedding related YouTube videos, and managing the collection through a polished administration workspace.

## Project Status

This repository is currently **specification-first** and intended for an automated Hermes build.

The complete MVP requirements are in [`SPEC.md`](./SPEC.md).

The authenticated content management API (albums, tracks, artwork) is documented in [`docs/content-api.md`](./docs/content-api.md).

## MVP Highlights

- Public MP3 streaming and downloads.
- Artist and album pages.
- Administrator-created public playlists.
- Persistent audio player with queue, shuffle, and repeat.
- Optional YouTube video per track.
- Invite-only listener accounts.
- Favourites, local listening history, and track comments.
- Single and batch MP3 uploads.
- Automatic MP3 metadata extraction.
- Polished drag-and-drop administration for albums and playlists.
- Self-hosted Supabase database, authentication, and file storage.

## Intended Architecture

- **Application:** Next.js and TypeScript.
- **Data:** Self-hosted Supabase Postgres.
- **Authentication:** Self-hosted Supabase Auth.
- **Media storage:** Self-hosted Supabase Storage.
- **Video:** YouTube iframe embeds.
- **Deployment:** Hermes autobuild pipeline and application VPS.

Audio files are stored as objects in Supabase Storage, not as database blobs. YouTube videos are embedded and are not downloaded or stored by JDTunes.

## Build Workflow

The planned automated workflow is:

1. Use `SPEC.md` as the authoritative product definition.
2. Produce a concise implementation plan.
3. Review the plan once.
4. Freeze the approved plan.
5. Build and test the application autonomously.
6. Deploy an internal release candidate.
7. Require explicit approval before public production deployment.

## MVP Scope Note

Only the administrator creates albums and playlists in the MVP. User-created playlists, public profiles, collaborative playlists, and additional uploader roles are intentionally deferred.

## Multi-Site Architecture

One deployment of this application serves multiple independent music sites. The active site is
resolved **server-side** from the request `Host` header on every page and API request — data
isolation does not depend on frontend JavaScript.

```text
freqdom.com  ─┐
k-luv.com   ──┼──► one Next.js app (127.0.0.1:4201) ──► one Postgres database
delayvector.com─┘            (nginx vhosts terminate TLS per domain)
```

- **`sites` table** (`supabase/migrations/002_multisite.sql`): `slug`, `domain`, `name`,
  `description`, `theme_config` (JSONB branding), `is_active`.
- **Content partitioning:** `albums`, `tracks`, `artists`, `playlists` and `homepage_features`
  carry `site_id`. Comments/favourites/engagement inherit isolation through their track FK.
  Slugs are unique per site, not globally. DB triggers reject cross-site links
  (`album_tracks`, `playlist_tracks`, `track_artists` must stay within one site).
- **Resolution:** `lib/site.ts` → `getActiveSite()` maps host → site (lowercase, strip port,
  strip `www.`). Unknown hosts fall back to `DEFAULT_SITE` (env slug, default `freqdom`);
  if that site is missing the request fails loudly rather than serving another site's data.
- **Isolation:** every public catalogue query filters by `site_id`; `getTrackById` and the
  stream/play/download APIs return 404 for tracks owned by another site.
- **Admin:** one admin workspace with a site selector (`freqdom_admin_site` cookie). All admin
  lists/mutations are scoped to the selected site; new uploads are stored under
  `<bucket>/<siteSlug>/<file>` (existing pre-multisite object paths are unchanged).
- **Branding:** `theme_config` may override `--accent*`, `--bg*` CSS variables, homepage hero
  text (`hero_kicker`/`hero_title`/`hero_subtitle`), `logo_path` and `favicon_path`. Freqdom
  ships with empty colour config and keeps the original near-black + mint theme.
- **DelayVector is behind authentication:** requests to `delayvector.com`/`www.delayvector.com`
  require a valid session. The root `proxy.ts` short-circuits logged-out calls (pages →
  `/login?next=<safe return path>`, APIs → 401 JSON) and the authoritative checks live in
  `lib/delayvector-guard.ts` inside every protected page and the media/data routes
  (`/api/images`, `/api/tracks/[id]/stream|download|play`). Sessions are server-side:
  the `jdtunes_session` cookie holds an opaque random token whose SHA-256 digest lives
  in `auth_sessions` (migration `005_auth_sessions.sql`), so Sign Out revokes the session
  and a copied pre-logout cookie is rejected, as are expired, unknown and
  disabled-account sessions. Only `/login`, `/accept-invite` and `/health` stay public.
  Freqdom and K-LUV keep their fully public catalogue. Optional env: `DELAYVECTOR_HOSTS`
  (comma-separated) overrides which hostnames are treated as DelayVector (default
  `delayvector.com`) for staging/preview vhosts.

### Adding another site (no redeploy of app code needed for data/branding)

1. `INSERT INTO sites (slug, domain, name, description, theme_config) VALUES (...)` —
   or ask the existing seed pattern in `002_multisite.sql`.
2. Point the domain's DNS A record (and `www`) at the application VPS.
3. Add an nginx vhost proxying that hostname to `127.0.0.1:4201` and issue a TLS certificate
   (copy the shape of the `freqdom.com` vhost).
4. Select the new site in admin and upload albums.

The app caches the site list for ~60s, so new sites go live within a minute of the insert.
