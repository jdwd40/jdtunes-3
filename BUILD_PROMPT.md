# Grok build prompt — JDTunes 3

You are the implementation agent for `/home/jd/work/jdtunes-3` on branch `master`.

Build the complete JDTunes 3 MVP. Read `SPEC.md` in full before changing code and treat it as the authoritative contract; read `README.md` and `THE_PLAN.md` as supporting architecture and execution guidance. If they conflict, `SPEC.md` wins. Preserve a concise record of assumptions and report unresolved risks honestly.

## Delivery boundary

Produce a complete, tested, internally runnable release candidate. Do not publicly deploy it. Do not change DNS, Nginx, live routes, global Hermes/Autobuild configuration, or any production service. Do not inspect or alter `https://supabase.jdwd40.xyz` without separate explicit owner approval. Do not deploy another Supabase or PostgreSQL instance. Prepare reviewed migrations, Storage policies and operator instructions, but exercise them only against disposable/local test infrastructure.

Never commit secrets or print them. Never put a service-role key in browser code. Do not push or deploy. Stop after implementation, verification, RC artifact/documentation and a final changed-file/test report.

## Required architecture

- Next.js App Router, strict TypeScript and a persistent root-layout player.
- Self-hosted Supabase Postgres, Auth and Storage at the eventual target URL `https://supabase.jdwd40.xyz`; browser receives only public URL/key, while privileged Auth/Storage work is server-only.
- Store object paths, not fixed URLs. Use suggested buckets `jdtunes-audio` and `jdtunes-images`; audio is private with short-lived stream/download access, images are public-read/admin-write. Never store audio in Postgres or YouTube media anywhere.
- Versioned forward migrations, generated database types, comprehensive RLS, hardened definer RPCs, explicit grants and server-side validation/rate limits.
- Typed repositories/services between UI and Supabase. Keep public pages server-renderable; use client components only for player and rich interactions.

## Required product

Implement exactly the roles and behavior in `SPEC.md`:

- Guests browse/search tracks and artists, use direct artist/album/playlist/track pages, stream/download MP3s, view optional lyrics/YouTube/comments and see public counts.
- Invite-only email/password listeners can favourite, keep device-local history, comment/edit/delete/report, reset passwords and immediately delete their accounts. They have no public profile and cannot create playlists.
- The sole owner-admin manages artists, tracks, albums, public playlists, homepage features, users/invites, disabled accounts, comments/reports, analytics and storage status through a polished first-class workspace.
- Tracks support multiple artists, required MP3 and dedicated cover, optional genre/plain-text lyrics/description/validated YouTube ID, duration/file size and memberships/order. MP3 only, maximum 50 MB. Extract title, artist, album, duration and track number as editable suggestions. A valid upload publishes immediately; there is no draft/archive state.
- Albums and playlists have public pages and manually ordered tracks/list positions. Tracks may belong to multiple albums. Collection deletion never deletes tracks.
- Home mixes manually featured tracks/artists/albums/playlists, latest tracks and manually selected popular content. Search excludes albums/playlists.
- Player supports play/pause, previous/next, seek, times, volume, shuffle, repeat and an add/remove/reorder queue. Persist current track/position and local history on the device only. Respect autoplay. Starting YouTube pauses audio and starting audio pauses YouTube.
- Public stream/download work without an account. Count meaningful plays with rapid-repeat protection; count valid downloads and use sanitized artist/title filenames.
- Comments are flat. Reported comments disappear from ordinary users pending admin restore/permanent deletion. Add basic anti-spam/rate limiting.
- Admin supports single/batch MP3 upload with per-file progress, metadata review, target-album-first batch behavior, cover preview, assignments and immediate post-upload reorder. Provide accessible drag-and-drop plus move controls for touch/keyboard, clear insertion targets, save state, unsaved warnings, useful feedback, safe undo where practical and destructive confirmations.
- Show required public/admin analytics and 40 GB/47 GB warnings against the 50 GB application storage budget without adding detailed personal surveillance.
- Deliver the dark, modern, responsive, accessible music-streaming visual design and all loading/empty/error/success states in the specification.

## Database and security contract

Implement at least `profiles`, `artists`, `tracks`, `track_artists`, `albums`, `album_tracks`, `playlists`, `playlist_tracks`, `homepage_features`, `favourites`, `comments`, `comment_reports`, `invitations` and a privacy-bounded engagement-event/counter design. Add exact foreign keys, uniqueness/order checks and indexes.

RLS must prove:

- only intended catalogue/count/comment data is public;
- listeners can mutate only their own favourites/comments/reports and read only their own private account data;
- reported comments are hidden from non-admin readers;
- disabled users cannot perform protected actions even with an old session;
- only admin can mutate content/order/features/invites/moderation or Storage;
- no user can self-promote; and
- service credentials never enter the client bundle.

Invitations are expiring, single-use and store only token digests. Account deletion removes identifying/Auth data and user favourites, removes or safely anonymises comments according to integrity, and retains anonymous aggregates. Admin disable/re-enable must block login and protected actions. Destructive object/database workflows must be idempotent and surface partial failures.

## Execution method

1. Inventory the repository and translate every `SPEC.md` requirement into a traceable checklist.
2. Implement in small vertical slices: foundation; schema/RLS/Storage; Auth/invites; public catalogue; stream/download; player; social actions; admin uploads/ordering; analytics/storage; hardening.
3. Use test-first development for security boundaries and core player/state behavior. Do not weaken an assertion to make implementation pass.
4. Keep scope strict. Do not add any item in `SPEC.md` section 22.
5. Use only disposable/local Supabase-compatible test resources. Never contact the owner's live Supabase, application VPS or public route.

## Mandatory verification

Create and run repository scripts for formatting check, lint, strict typecheck, unit tests, component tests, SQL/RLS and Storage policy tests, integration tests, Playwright desktop/mobile journeys and production build. Verify:

- guest browse/search/stream/download and direct routes;
- invite acceptance/replay rejection, login/reset, disable/re-enable and self-delete;
- cross-user/RLS denial and admin-only operations;
- single and batch upload, 50 MB/type checks, metadata edits, temporary-object cleanup and permanent track deletion;
- album/playlist drag and accessible reorder, concurrent reorder safety and collection-delete semantics;
- player navigation persistence, queue/shuffle/repeat, local history, autoplay handling and audio/YouTube arbitration;
- favourites, comment ownership/report/moderation and rate limiting;
- counter dedupe, meaningful download filename and stream range behavior;
- responsive/accessibility states, no secret in output/bundle, health smoke and reproducible RC build.

Acceptance is every `SPEC.md` section 21 item plus green quality gates. If live integration is needed to prove an item, mark it as a cutover prerequisite rather than touching `supabase.jdwd40.xyz`. Finish with the files changed, commands and real results, remaining risks, RC run instructions and the separately gated Supabase/application cutover checklist. Do not deploy.
