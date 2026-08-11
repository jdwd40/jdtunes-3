# Content Management API

Authenticated JSON/multipart API for managing the catalogue (albums, tracks, artwork) —
issue #5. Base path: `/api/admin/content`. Every endpoint is admin-only and site-scoped.

## Authentication

Two mechanisms; every request must use one of them.

### 1. Session cookie (browser)

The existing signed httpOnly session cookie (`jdtunes_session`) from logging in at
`/login`. Browser scripts and `fetch` calls from the admin UI work with no extra setup.

### 2. Bearer API token (scripts / external agents)

```
Authorization: Bearer jdt_<64 hex chars>
```

Tokens are provisioned per admin profile by someone with database access:

```bash
npx tsx scripts/api-token.ts create admin@example.com "deploy-bot"   # prints the raw token ONCE
npx tsx scripts/api-token.ts list [admin@example.com]
npx tsx scripts/api-token.ts revoke <token-id|label>
```

Security properties:

- Only the SHA-256 digest of a token is stored (`api_tokens` table, migration
  `003_api_tokens.sql`). The raw token is shown exactly once and cannot be recovered —
  revoke and re-create if lost.
- Tokens are individually revocable and act with the owning admin's permissions.
  Revoking the token or disabling the profile takes effect immediately.
- A request with an `Authorization` header never falls back to cookie auth: a bad token
  gets a 401, not a silent browser session.
- The token is a secret. Never commit it, log it, or send it to any other host.

## Site scoping (multisite)

Every read and write is scoped to exactly one site:

- Default: the admin-selected site (same httpOnly-cookie semantics as the admin UI,
  falling back to the default site — see `getAdminSite` in `lib/site.ts`).
- Override per request with `?site=<slug>` (e.g. `?site=kluv`). Unknown slugs → `400
  { ok: false, error: "Unknown site." }`. This lets scripts target a site without cookies.

IDs from another site behave as "not found" (404) — cross-site reads/writes are never
performed.

## Response & error format

Success: `{ "ok": true, ... }` (201 for creates, 200 otherwise).
Failure: `{ "ok": false, "error": "<human-readable message>" }` with a consistent status:

| Status | Meaning |
| ------ | ------- |
| 400 | Validation failure (malformed JSON, bad UUID, invalid metadata, bad upload, invalid image path, unknown site) |
| 401 | No valid credentials (`Authentication required.`) |
| 403 | Valid credentials, not an admin (`Admin only.`) |
| 404 | Resource not found in this site |
| 500 | Generic `Internal server error.` — internals (SQL, filesystem paths, secrets) are logged server-side, never returned |

`audio_path`, `image_path`, `cover_path` fields are storage object paths
(`jdtunes-audio/<site>/…`, `jdtunes-images/<site>/…`) — not filesystem paths. They are
safe to store and pass back to the API. `image_url`/`cover_url`/`stream_url` are
ready-to-use public URLs.

## Endpoints

### Albums

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/admin/content/albums` | List albums (position order) with track counts |
| POST | `/api/admin/content/albums` | Create album. JSON `{ title (required), cover_path? }` → 201 |
| GET | `/api/admin/content/albums/{id}` | Album detail with ordered tracks |
| PATCH | `/api/admin/content/albums/{id}` | Partial edit: `{ title?, cover_path? }` (cover_path must be a site-owned image path; use the artwork endpoint to upload a new one) |
| DELETE | `/api/admin/content/albums/{id}` | Delete the album. **Tracks are not deleted** — they remain in the library |
| PUT/POST | `/api/admin/content/albums/{id}/artwork` | Replace cover (see Artwork below) |
| PUT | `/api/admin/content/albums/{id}/tracks` | Replace the ordered track list: `{ track_ids: string[] }` |

`PUT …/tracks` is the single operation for album membership: it assigns tracks,
reassigns them between albums (add to the new album's list, omit from the old one),
removes them, and sets track order (array order = position). Duplicates are removed
keeping first occurrence; an empty array clears the album. Every ID must be a UUID of a
track in the same site, otherwise the whole list is rejected (400) and membership is
unchanged.

### Featured album (issue #14)

The featured album is a singular, persistent per-site setting (table
`site_featured_albums`) naming the release the public discography opens with — separate
from the multi-row `homepage_features` spotlight lists. Other albums remain selectable
on the public pages regardless.

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/admin/content/featured-album` | Current setting: `{ ok, site, featured_album_id, album }` — both `null` when unset (`album` is the full album detail with ordered tracks when set) |
| PUT | `/api/admin/content/featured-album` | Set/change/clear: JSON `{ "album_id": "<uuid>" }` to set or change, `{ "album_id": null }` to clear. Response mirrors GET |

Validation: malformed JSON, a missing/non-string `album_id` or a non-UUID string → 400;
a UUID that is unknown or belongs to another site → 404 `Album not found.` (the setting
is left unchanged). Deleting the featured album (via `DELETE …/albums/{id}` or the
admin UI) automatically clears the setting — the next GET returns `null`s and the
discography falls back to its first release.

### Tracks

| Method | Path | Description |
| ------ | ---- | ----------- |
| GET | `/api/admin/content/tracks` | List tracks, newest first. Query: `limit` (1–200, default 100), `offset`, `q` (title search). Returns `{ total, limit, offset, tracks }` |
| POST | `/api/admin/content/tracks` | Upload/create a track (multipart, below) → 201 |
| GET | `/api/admin/content/tracks/{id}` | Track detail: metadata, artists, album memberships |
| PATCH | `/api/admin/content/tracks/{id}` | Partial metadata edit (below) |
| DELETE | `/api/admin/content/tracks/{id}` | Permanently delete the track and its stored audio/image objects; album memberships and homepage features are cleaned up |
| PUT/POST | `/api/admin/content/tracks/{id}/artwork` | Replace cover (see Artwork below) |

**Upload (`POST /tracks`)** — multipart form fields:

- `file` (required): MP3, `audio/mpeg` or `.mp3` name, 1 byte–50 MB.
- `cover` (optional): JPEG/PNG/WebP. Cover priority: explicit `cover` → artwork embedded
  in the MP3 → `cover_path` field (existing site image) → the cover of `album_id`.
  If none yields an image → 400 (a cover is required).
- Optional strings: `title` (defaults to MP3 title tag, then filename), `artists`
  (comma-separated; found-or-created in the site; required if the MP3 has no artist tag),
  `genre`, `description`, `lyrics`, `youtube_id` (exactly 11 chars of `A–Z 0–9 - _`),
  `album_id` (appends the track to that album and promotes the track art to the album
  cover when the album has none).
- Response: `{ ok, trackId, extracted, track }`. `extracted` is the parsed MP3 metadata
  (title/artist/album/duration/track number suggestions).

**Edit (`PATCH /tracks/{id}`)** — JSON body with any of `title`, `genre`, `description`,
`lyrics`, `youtube_id` (each a string; `null` or `""` clears the field), and/or
`artists` (array of names, replaces the track's artist list; at least one required).
Omitted keys are unchanged. Example: `{ "genre": "ambient", "youtube_id": null }`.

### Images & artwork

`POST /api/admin/content/images` — multipart `file` (JPEG/PNG/WebP, ≤10 MB) → 201
`{ ok, path, url }`. Use `path` as `image_path`/`cover_path` elsewhere.

Artwork replacement (`PUT|POST …/albums/{id}/artwork`, `…/tracks/{id}/artwork`) accepts
 either:

- multipart `file` (JPEG/PNG/WebP, ≤10 MB) — upload + replace in one call, or
- JSON `{ "image_path": "jdtunes-images/<site>/<file>" }` — an already-uploaded image
  owned by this site **whose storage object still exists**.

Successful album responses include `cover_path` and `cover_url`; successful track responses
include `image_path` and `image_url`, plus the updated resource. A database path alone is
never treated as a valid reusable image: if its storage object is missing, the request is
rejected and the stale path is not propagated. Track uploads using `cover_path` reject missing
objects; when an album cover path is stale, it is cleared before the upload continues so a
broken reference cannot be reused.

Replacement is failure-safe: the database is pointed at the new image first; the old
object is deleted afterwards and only when no other row references it. If association fails,
the existing artwork is untouched and any fresh upload is removed.

## curl examples

```bash
TOKEN=jdt_xxx ; BASE=http://localhost:3000/api/admin/content

# List albums on site "kluv"
curl -s -H "Authorization: Bearer $TOKEN" "$BASE/albums?site=kluv"

# Create an album
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"New Album"}' "$BASE/albums"

# Upload a track with cover, attached to an album
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -F file=@song.mp3 -F cover=@cover.jpg \
  -F 'artists=Artist One, Artist Two' -F album_id=<album-uuid> "$BASE/tracks"

# Set album track order
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"track_ids":["<uuid2>","<uuid1>"]}' "$BASE/albums/<album-uuid>/tracks"

# Read / set / clear the featured album
curl -s -H "Authorization: Bearer $TOKEN" "$BASE/featured-album?site=kluv"
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"album_id":"<album-uuid>"}' "$BASE/featured-album"
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"album_id":null}' "$BASE/featured-album"

# Replace album artwork with a fresh upload (Delay Vector)
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -F file=@new-album-cover.jpg \
  "$BASE/albums/<album-uuid>/artwork?site=delayvector"

# Replace artwork for the two affected Delay Vector tracks
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -F file=@latency-of-the-self.jpg \
  "$BASE/tracks/<latency-track-uuid>/artwork?site=delayvector"
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -F file=@second-hand-reality.jpg \
  "$BASE/tracks/<second-hand-track-uuid>/artwork?site=delayvector"

# Generic track artwork replacement
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -F file=@new-cover.png \
  "$BASE/tracks/<track-uuid>/artwork"
```

## Notes

- Writes revalidate the same public/admin pages as the admin UI actions, so the site
  stays coherent after API calls.
- Uploads share the exact pipeline of the admin UI (`lib/track-upload.ts`): same limits,
  same storage layout (`<bucket>/<site>/<uuid>.<ext>`), same metadata extraction, and a
  failed database write removes freshly stored files so no orphans are left.
- Test boundary: end-to-end upload tests mock the MP3 parser and storage writes; all
  validation, database, auth and site-isolation behaviour runs against the real test
  database with generated rows that are cleaned up.
