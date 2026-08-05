# JDTunes 3 — Release Candidate (2026-08-05, Kimi K3)

Implementation commit: `e643951479692414939599f9822e58c929da8e3d`
(This document is committed in a follow-up docs commit; the READY marker carries the final HEAD SHA.)

## What this is

A working, usable music site per SPEC.md: public catalogue + streaming player, invite-only
listeners, and a first-class admin workspace. Runtime is local Postgres + filesystem storage —
production-viable on the app VPS and Supabase-compatible for later cutover. Verified end-to-end
against the production build (browser-driven: invite→signup→favourite→comment→report→moderate;
upload→stream→delete; player persistence).

## Quality gate results (at implementation commit)

- `npm run lint` — 0 errors, 0 warnings
- `npm test` — 27/27 vitest unit tests pass (slug, filename sanitize, session tokens, storage tokens/path guard, rate limit, formatting)
- `npm run build` — success, 31 routes (all real app routes; Turbopack emits 2 benign file-tracing warnings about dynamic `path.join` in `lib/storage.ts`)
- `BASE_URL=http://127.0.0.1:4201 npm run smoke` — 10/10 checks pass against `npm start` production server
- Live browser verification: invite accept, login/logout, favourite, comment post, report → hidden from guests → admin restore, admin dashboard/tracks/upload/delete, player playback + persistence across navigation

## Run locally

```bash
npm ci
cp .env.example .env.local       # then edit values (never commit .env.local)
npm run db:setup                 # idempotent migrations against DATABASE_URL
ADMIN_PASSWORD='pick-a-strong-one' npm run seed:admin
npm run seed:demo                # optional demo artists/tracks/album/playlist (needs ffmpeg)
npm run build && npm start       # serves on HOST:PORT (127.0.0.1:4201 per .env.local)
```

## Environment variables (all documented in .env.example)

- `DATABASE_URL` — Postgres connection (local pg now; Supabase pooler at cutover)
- `AUTH_SECRET` — HMAC secret for sessions/signed URLs (REQUIRED in production; generate with `openssl rand -hex 32`)
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — admin bootstrap for seed:admin (random one-time password printed if unset)
- `STORAGE_ROOT` — filesystem storage root (default `./data/storage`; on VPS use an absolute path outside the release dir)
- `HOST` / `PORT` — bind address (production: `127.0.0.1` / `4201` behind Nginx)
- `PLAY_COUNT_WINDOW_MINUTES` (5), `COMMENT_RATE_LIMIT_PER_MIN` (3)
- `NEXT_PUBLIC_SITE_URL` — optional, for OG metadata base
- Supabase vars (`NEXT_PUBLIC_SUPABASE_URL` etc.) — reserved for cutover, unused in local-pg mode

## Cutover notes for the controller

1. Check out this commit on the app VPS, `npm ci`, create `.env.local` (or PM2 env) with production
   `DATABASE_URL`, `AUTH_SECRET`, `STORAGE_ROOT`, `HOST=127.0.0.1`, `PORT=4201`, `ADMIN_EMAIL`.
2. Create the production database, then `npm run db:setup` (creates a local `auth.uid()` shim on
   plain Postgres; skipped automatically on real Supabase).
3. `ADMIN_PASSWORD=... npm run seed:admin` (or omit to get a generated one-time password).
4. Optionally `npm run seed:demo` so the site is not empty (requires ffmpeg on the VPS);
   otherwise upload the first tracks via /admin/tracks/new.
5. `npm run build`, then run `npm start` under PM2 (new app name, port 4201).
6. Nginx: point `todo.jdwd40.com` at `127.0.0.1:4201` at cutover. `/health` is unauthenticated
   for uptime checks. Keep the old todo app's PM2 process until rollback is no longer needed.
7. Rollback: re-point Nginx to the old app; this app owns only its own DB + STORAGE_ROOT.

## Known gaps vs full SPEC (deliberate, per task triage)

- Batch MP3 upload UI not shipped (single upload works well; API handles one file per request).
- Drag-and-drop is native HTML5 (desktop) with up/down buttons as the touch alternative;
  `@hello-pangea/dnd` dependency present but not wired.
- No Playwright e2e and no automated RLS simulation tests (vitest + smoke + live browser verification instead).
- Invite tokens are shared manually (no SMTP in local mode); forgot-password is admin-assisted reset.
- Playlists table has a legacy `featured` column that is unused; homepage featuring is driven
  exclusively by `homepage_features`.
- Supabase Auth/Storage cutover pending: schema is compatible (RLS policies included in migration,
  storage paths bucket-prefixed); app-layer enforcement is the security boundary in local-pg mode.

## Security notes

- No secrets in git (`.env*` ignored). `AUTH_SECRET` signs sessions + storage tokens.
- All admin mutations are server-enforced (layout guard + per-action `requireAdmin` + 403 on upload APIs).
- Path traversal guards on every storage read; upload type/size validated server-side.
- Rate limits: login 10/min/IP, comments 3/min/user, reports 5/min/user, downloads 30/min/IP,
  play counts deduped per window via one-way hash.
