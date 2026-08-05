# JDTunes 3 implementation plan

## Goal and fixed boundaries

Build the MVP in `SPEC.md` as a self-hosted Next.js/TypeScript music application backed by the owner's existing Supabase installation at `https://supabase.jdwd40.xyz`. `SPEC.md` is authoritative; `README.md` is supporting context. The deliverable is an internally tested release candidate and cutover documentation, not a public deployment.

Do not inspect or modify the shared Supabase installation during implementation without separate owner approval. Do not deploy another Supabase/PostgreSQL instance, expose or commit credentials, store audio in PostgreSQL, store YouTube files, or add features listed outside the MVP.

## Architecture

- Next.js App Router with strict TypeScript, server-rendered public discovery/detail pages, client islands for playback and rich admin interactions, and a root layout containing the persistent player.
- Supabase Postgres is authoritative for catalogue, ordering, engagement, moderation and aggregate activity; Auth provides email/password sessions; Storage holds MP3 and images.
- Browser code receives only the public Supabase URL/key. Privileged Auth/Storage operations use server-only route handlers/actions and a service-role credential. RLS remains the final database boundary.
- Store Storage object paths, never fixed full URLs. Use private `jdtunes-audio` objects with short-lived server-issued stream/download URLs and a public-read/private-write `jdtunes-images` bucket. Do not proxy or store YouTube media.
- Use a typed repository/service layer so UI code does not scatter Supabase calls. Validate all server inputs and uploads. Add rate limits at the application/reverse-proxy boundary and database-safe deduplication for counters.

## Data, RLS and Storage design

Create versioned, forward-only Supabase migrations and generated TypeScript types. Use UUID keys, UTC timestamps, foreign keys, unique constraints, check constraints and indexes for all list/search/order paths.

Core relations:

- `profiles`: Auth UUID, listener/admin role, disabled timestamp and deletion-safe metadata. Enforce one primary admin operationally; no browser-controlled role changes.
- `artists`, `tracks`, `track_artists`: reusable artists and many-to-many collaborations. Tracks contain title, genre/lyrics/description/YouTube ID, duration, file size, audio/image object paths, counts and timestamps. A persisted track exists only after required title, artist, MP3 and cover validation succeeds; there is no draft/archive status.
- `albums`, `album_tracks`; `playlists`, `playlist_tracks`: ordered many-to-many membership with unique parent/track and unique/validated positions. Album/playlist deletion never deletes tracks.
- `homepage_features`: typed references and explicit positions for manually featured/popular tracks, artists, albums and playlists. Latest tracks remain query-derived.
- `favourites`: unique user/track rows.
- `comments` and `comment_reports`: flat comments only; author edit/delete, report state, moderator restore/permanent delete. Reported comments are hidden from ordinary readers immediately.
- `engagement_events` (or separate bounded event tables): anonymous play/favourite/download activity sufficient for recent aggregate admin activity, without detailed personal surveillance. Maintain public per-track counters transactionally through RPCs.
- `invitations`: token digest, target email, expiry, used/revoked timestamps and creator. Never store raw invite tokens.

RLS policy matrix:

- Guests and listeners may select public catalogue, visible comments and public aggregate counts.
- Authenticated active listeners may manage only their own favourites/comments/reports and read their own profile. No public profiles.
- Only the admin may mutate catalogue, ordering, homepage features, moderation state, invitations or storage objects and may read admin analytics/storage summaries.
- Disabled users fail protected database actions even if an old Auth token remains valid. Admin disable/re-enable also uses the Supabase Admin API where supported.
- Definer functions have fixed search paths, explicit signature grants and internal authorization checks. No service-role key enters browser code.

Storage rules:

- Accept MP3 only, maximum 50 MB, checked before upload and rechecked server-side from object metadata/content signature. Images receive a strict MIME/size allowlist.
- Admin obtains scoped signed upload URLs. Upload to a temporary prefix, extract metadata, validate, then transactionally create the track and promote/reference final objects. Failed/orphaned temporary objects are cleaned safely.
- Extract title, artist, album, duration and track number; treat extracted values as editable suggestions. Batch upload requires target album first and reports progress/result per file.
- Permanent track deletion uses an explicit confirmation and an idempotent server workflow that removes relational data and both Storage objects; recover/report partial failures rather than silently orphaning data.
- Calculate bucket usage server-side. Warn at 40 GB and 47 GB against the 50 GB application budget.

## Auth, invitations and account lifecycle

- Email/password only; no open registration, social login or public profiles.
- Admin can create an account directly or issue a single-use, expiring invitation. Acceptance validates the digest/email/expiry, creates or completes the Auth account, marks the invite used atomically and cannot be replayed.
- Use the existing self-hosted Auth mail path for essential invite/reset mail without changing its SMTP configuration. Support expired/invalid link states and password reset.
- On every protected action, require an active profile. Disabled accounts cannot sign in or mutate data.
- Self-deletion is immediate through a re-authenticated server endpoint: remove/anonymise user-owned rows according to schema integrity, delete Auth identity and identifying profile data, and retain only anonymous aggregate statistics.

## Public application and player

- Implement responsive home, search, artist, album, playlist and track pages with direct URLs, metadata/Open Graph data, accessible loading/empty/error states and dark modern artwork-led design.
- Search only track titles and artist names. Public pages expose streaming, meaningful sanitized MP3 downloads, optional plain-text lyrics, validated YouTube embed, flat visible comments, play/favourite counts and required relationships.
- Root player state owns the audio element, queue and media-session integration. Support play/pause, previous/next, seek, time/duration, volume, shuffle, repeat and queue open/add/remove/reorder.
- Persist current track/position, queue preferences and recent listening history locally by device; do not add cross-device history. Respect autoplay restrictions and recover cleanly from unavailable/deleted tracks.
- Coordinate YouTube IFrame API and audio bidirectionally: either starting pauses the other; preserve standard fullscreen controls.
- Count a play only after a meaningful playback threshold and reject obvious rapid repeats with a privacy-preserving client/session fingerprint and database uniqueness window. Downloads increment only through the validated download action and use sanitized artist/title filenames.

## Admin workspace

- Create protected Dashboard, Tracks, Artists, Albums, Playlists, Users/Invitations, Comments/Reports, Analytics and Storage sections.
- Provide single and batch upload, metadata review/correction, cover preview, artist/album assignment, optional YouTube/lyrics, per-file progress and precise recovery errors.
- Provide one primary organisation workspace for searchable track library plus album/playlist ordering. Use accessible drag-and-drop with visible insertion targets, optimistic feedback only after safe mutation, unsaved-state warnings, non-destructive undo where practical and explicit move buttons for touch/keyboard.
- Use transactional reorder RPCs that validate the complete ordered ID set and serialize conflicting changes. Keep albums/playlists when tracks move; keep tracks when collections are deleted.
- Dashboard/analytics show total and per-track plays/favourites/downloads and recent aggregate activity. Do not introduce detailed user-level surveillance.

## Staged implementation

1. Establish Next.js/TypeScript structure, quality scripts, environment validation, typed Supabase clients and security-safe server/browser boundaries.
2. Add migrations, seed-free policy tests, generated types, RLS/grant audit, Storage policies and disposable test fixtures.
3. Build Auth, invitations, disable/re-enable, password reset and self-deletion flows.
4. Build catalogue reads, public routes, search/SEO, stream/download/counting endpoints and responsive public UI.
5. Build persistent player, local queue/history and YouTube coordination.
6. Build favourites, comments, reports and moderation.
7. Build admin CRUD, uploads/metadata, ordering workspace, homepage features, analytics and storage warnings.
8. Harden accessibility, rate limits, failure recovery, responsive/touch behavior and secret scanning.
9. Produce an internal RC artifact and operator documentation. Prepare migrations/bucket/config manifests for later reviewed application; do not apply them to `supabase.jdwd40.xyz` or publish the app.

## Verification and acceptance

Use disposable/local test infrastructure only. Add and run:

- Unit tests for validation, metadata mapping, filenames, queue/shuffle/repeat, local persistence, counter dedupe and YouTube/audio arbitration.
- Component tests for public/admin states, keyboard/touch alternatives, upload failures and destructive confirmations.
- SQL/RLS tests as guest, listener, disabled listener, other listener and admin; include Storage read/write policy tests, invite replay, comment report visibility, reorder concurrency and account deletion.
- Integration tests for signed upload/finalization, stream range behavior, counted downloads, Auth/invite/reset/disable/delete and object-cleanup failure recovery.
- Playwright journeys on desktop and mobile for guest listening/download, invited listener favourite/comment/history, admin batch upload/arrangement/moderation and persistent playback through navigation.
- Lint, formatting check, strict typecheck, unit/integration/E2E suites, production build, dependency/secret scan and RC smoke/health check.

Acceptance requires every criterion in `SPEC.md` section 21, no unauthorised Storage write, no service secret in the browser bundle, and a documented clean rollback/cutover procedure. Record any unresolved failure honestly; do not weaken tests or scope to declare success.

## Deployment assumptions and cutover boundary

Prepare a reproducible Next.js production artifact suitable for the application VPS, environment-variable inventory, health endpoint, migration ordering, bucket/policy manifest, backup/restore prerequisites, reverse-proxy assumptions and smoke checklist. The owner must separately approve Supabase inspection, backup, migration/bucket creation, internal deployment and any later public routing. This plan stops at an internally tested RC; DNS, Nginx, live routes and public production are untouched.

## Explicitly out of scope

Everything in `SPEC.md` section 22, including open registration, public profiles, user/private/collaborative playlists, musician uploads, multiple admins, threaded comments, non-MP3 audio, native/PWA clients, recommendations, calculated popularity, cross-device history, scheduled/draft/archive publishing, marketing mail, detailed user analytics and generic releases.
