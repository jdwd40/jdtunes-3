# JDTunes 3 Implementation Checklist (traceable to SPEC.md)

Status after the Kimi K3 release-candidate pass (2026-08-05). Checked items are implemented AND verified (unit test, smoke script, or live browser check on the production build).

## 1. Product Summary & MVP Goals (SPEC 1-2)
- [x] Polished public music-listening experience (dark streaming UI, verified in browser)
- [x] Albums with manually ordered tracks
- [x] Admin-created public playlists
- [x] Persistent music player with queue, shuffle, repeat (verified playing + persisting across navigation)
- [x] Optional YouTube per track, coordinated with audio (YT play pauses audio; audio pauses YT via IFrame API + window events)
- [x] Invite-only listener accounts (verified end-to-end: token → accept → signed in)
- [x] Favourites, local history, comments (all verified live)
- [x] First-class admin workspace for uploads, arrangement, moderation (verified live)
- [x] MP3 + images in storage (local FS emulation; Supabase-compatible paths, cutover-ready)
- [x] Responsive desktop/mobile, dark modern design (Tailwind, responsive grids/bars)
- [x] No features from section 22

## 3. User Roles (SPEC 3)
- [x] Guest: browse, search tracks/artists, stream, download, YT, lyrics, comments (view), public counts, direct links
- [x] Guest cannot: fav, comment, admin (server-enforced; /admin 307 for guests, upload API 403 — smoke-tested)
- [x] Listener (invite-only): all guest + fav/unfav, local history, comment/edit/delete own, report, self-delete account
- [x] Listener: no public profile, cannot create playlists
- [x] Admin (sole owner): full manage artists/tracks/albums/playlists/homepage/users/invites/moderation/analytics/storage
- [x] No public musician uploads, no multi-admin in MVP (admin role cannot be created via UI; self-delete limited to listeners)

## 4. Auth & Accounts (SPEC 4)
- [x] Email/password (local pg + bcrypt; Supabase Auth swap at cutover)
- [x] Invite-only registration (single-use, expiring, digest-only tokens — verified)
- [x] Admin creates accounts or sends invites (users/invites admin page)
- [x] Password reset support (admin reset per user; forgot-password documented as admin-assisted)
- [x] No social login
- [x] Disabled users cannot sign in or perform protected actions (fresh DB check on every request)
- [x] Self-delete: immediate, removes favs, anonymises comments, removes identifying data, retains aggregates

## 5. Tracks (SPEC 5)
- [x] Title, 1+ artists (track_artists), MP3, dedicated cover, optional genre/lyrics/description/validated YT ID
- [x] Duration, file size, album/playlist memberships, order, play/fav/download counts, timestamps
- [x] Required for publish: title, >=1 artist, MP3, cover (server-validated; 400 otherwise — verified)
- [x] MP3 only, <=50MB (server-validated)
- [x] Auto extract on upload: title/artist/duration (music-metadata) + embedded artwork fallback
- [x] Publish immediately; no draft/archive
- [x] Permanent delete: confirm + removes audio/cover/comments/favs/relations (verified: DB row + files removed)

## 6-8. Artists / Albums / Playlists (SPEC 6-8)
- [x] Reusable artists, multi-artist tracks, artist page (name/image/bio/tracks/albums)
- [x] Albums: title/cover/ordered tracks/public page/manual position; delete keeps tracks
- [x] Playlists: admin-only, public, ordered, featured; delete keeps tracks
- [x] Admin: create/rename/delete, cover upload, add/remove, reorder (HTML5 drag + up/down), feature on homepage
- [x] One-workspace arranger with library search, dirty state, undo, unsaved-change warning

## 9. Music Player (SPEC 9)
- [x] Persistent in root layout across navigation (verified)
- [x] Controls: play/pause, prev/next, seek, time/duration, volume/mute, shuffle, repeat (off/all/one), queue
- [x] Queue: auto-next, add, play-next, remove, reorder (up/down), clear, click-to-jump
- [x] Local persist: queue/current/position/volume/shuffle/repeat + listening history (device-local)
- [x] Autoplay respected (play() rejection handled), unavailable tracks skipped (onError advances)

## 10. YouTube (SPEC 10)
- [x] Optional validated 11-char YT ID per track (server-validated)
- [x] Embed on track page (IFrame API), no download/proxy/store
- [x] YT start pauses audio; audio start pauses YT (window events)
- [x] Standard YT fullscreen controls preserved

## 11-14. Track pages / Search / Favourites / Downloads (SPEC 11-14)
- [x] Track page: cover, title, linked artists, controls, genre, description, lyrics, YT, counts, download, flat comments
- [x] Metadata/OG per track, artist, album, playlist (generateMetadata)
- [x] Search: track titles + artist names only
- [x] Homepage: manual featured tracks/artists/albums/playlists + latest tracks
- [x] Favourites: listener toggle, public counts, favourites page
- [x] Play counts: guests+listeners, dedupe window via one-way hash (verified double-post only counts once)
- [x] Downloads: anyone, count increment (1/min/IP dedupe), sanitized "Artist - Title.mp3" filename (smoke-verified)

## 15. Comments (SPEC 15)
- [x] Track pages only, flat, listener-only posting, immediate visibility
- [x] Edit/delete own; admin delete
- [x] Report hides from non-admin until review (verified guest-hidden, admin sees "reported")
- [x] Admin restore or delete (restore verified live)
- [x] Rate limits: comments 3/min, reports 5/min, login 10/min/IP

## 16. Admin Experience (SPEC 16)
- [x] Sections: Dashboard, Tracks, Artists, Albums, Playlists, Users/Invites, Comments, Storage (Analytics folded into dashboard)
- [x] Reorder with drag + up/down alternatives; cover previews; search/filter; confirmations; loading/success/empty/error states; unsaved-change warning + undo in arranger
- [x] Single MP3 upload with progress bar, metadata review/override, cover preview, artist/album/YT/lyrics assignment
- [~] Batch upload: NOT shipped this pass (documented gap; upload API is single-file)
- [x] Mobile-usable (up/down buttons instead of drag dependency)

## 17. Analytics (SPEC 17)
- [x] Admin dashboard: totals, per-track plays/favs/downloads, recent activity feed
- [x] Public: play/fav counts only
- [x] No user-level listening surveillance

## 18. Visual Design (SPEC 18)
- [x] Dark modern style, consistent cards, artwork-forward, focus-visible, touch-friendly, empty states

## 19. Storage & Infra (SPEC 19)
- [x] Forward-only migrations, idempotent db:setup
- [x] Buckets emulated as jdtunes-audio / jdtunes-images dirs; paths only in DB
- [x] Server-side type/size validation; admin-only uploads (403 for guests — smoke-tested)
- [x] Path traversal guards on all storage reads
- [x] Storage usage dashboard with 40GB/47GB/50GB thresholds

## 20. Security & Reliability (SPEC 20)
- [x] RLS policies in migration (documented for Supabase; app-layer enforcement in local mode)
- [x] Admin-only mutations server-enforced; no service key in browser; HMAC session cookies (httpOnly)
- [x] Rate limits (auth, comments, reports, downloads, play dedupe)
- [x] Sanitized filenames/inputs; invite digests; disabled accounts blocked even with old session
- [x] No committed secrets (.env* ignored; AUTH_SECRET documented)

## 21. MVP Completion Verification
- [x] Guests: browse/search/stream/download/direct routes (smoke + browser)
- [x] Public artist/album/playlist pages (200-verified)
- [x] Player + queue + shuffle + repeat (browser-verified)
- [x] YT coordination (code-verified; requires internet for live YT)
- [x] Invite-only auth (browser-verified)
- [x] Listener fav + comment (browser-verified)
- [x] Local history (localStorage, account page)
- [x] Report + moderation (browser-verified)
- [~] Batch upload (dropped this pass)
- [x] Metadata extract (upload API returns extracted fields — verified)
- [x] Albums/playlists arrange + from library (arranger workspace)
- [x] Homepage features control (star toggles — verified state changes)
- [x] Public + admin stats
- [x] Storage perms prevent unauth writes (403 verified)
- [x] Lint (0 errors), tests (27 vitest), prod build pass, smoke (10 checks)
- [x] RC internally runnable (prod build served + verified on :4201)

## Test Requirements (scaled per task guidance)
- [x] Unit: slug, sanitize filename, session tokens, storage tokens/path guard, rate limit, formatting (27 tests)
- [x] Smoke: health, pages, stream, range, download, play dedupe, admin gating
- [ ] SQL/RLS role tests (policies documented; enforced at app layer in local mode — deferred)
- [ ] Playwright journeys (deferred; live manual browser verification performed instead)

## Cutover Prep (not executed)
- [x] Migrations Supabase-compatible (auth.uid() shim only created on plain Postgres)
- [x] Env inventory (.env.example documents all vars)
- [x] Operator instructions in RELEASE_CANDIDATE.md
- [x] Not applied to live; no deploy performed

## Known gaps vs full SPEC
- Batch MP3 upload UI (single upload works; API is one-file-per-request)
- Drag-and-drop is native HTML5 (desktop) with up/down buttons; @hello-pangea/dnd dependency unused
- No automated RLS simulation tests; no Playwright e2e
- Invite delivery is manual token sharing (no SMTP in local mode)
