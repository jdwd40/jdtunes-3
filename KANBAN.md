# JDTunes 3 KANBAN (Kimi K3 pass, 2026-08-05)

## Done
- [x] Repo inventory, DB connectivity verified, Next 16 breaking-change docs read
- [x] Foundation libs (slug, session token, rate limit, storage hardening, catalogue queries)
- [x] Idempotent migrations + `npm run db:setup` (with local auth.uid() shim)
- [x] `seed:admin` from ADMIN_EMAIL/ADMIN_PASSWORD (random one-time password if unset)
- [x] Auth: login/logout/accept-invite pages + server actions, server-enforced admin guard
- [x] Stream (HTTP range) / download (sanitized filename + count) / play-count (dedupe window) APIs
- [x] Public pages: home (featured + latest), search, track, artist, album, playlist — verified 200
- [x] Persistent player (queue add/remove/reorder, shuffle, repeat, volume, localStorage, history, YT coordination)
- [x] Social: favourites, comments (add/edit/delete/report), moderation (hide/restore/delete), self-delete account
- [x] Admin workspace: dashboard, upload (metadata extract), track edit, artists, albums, playlists + arrange, users/invites, reports, storage
- [x] `seed:demo` (ffmpeg-generated MP3s + sharp covers, idempotent)
- [x] vitest unit tests (27 passing) + scripts/smoke.mjs (10 passing against prod build)
- [x] Gates: lint 0 errors/0 warnings, build OK (29 real routes), live browser verification of auth/social/admin/player
- [x] Docs: checklist updated, RELEASE_CANDIDATE.md, local commits, READY marker

## Dropped / deferred (see RELEASE_CANDIDATE.md)
- Batch upload UI (single upload ships; upload API accepts one file per request)
- Playwright e2e (vitest + smoke script + live browser verification instead)
- Drag-and-drop uses native HTML5 DnD + up/down buttons (@hello-pangea/dnd not wired)
- SPEC section 22 extras; Supabase Auth/Storage cutover (migrations kept compatible)
