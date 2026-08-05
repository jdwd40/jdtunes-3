# JDTunes 3

JDTunes 3 is a self-hosted music-streaming website for publishing original music, arranging albums and curated playlists, embedding related YouTube videos, and managing the collection through a polished administration workspace.

## Project Status

This repository is currently **specification-first** and intended for an automated Hermes build.

The complete MVP requirements are in [`SPEC.md`](./SPEC.md).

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
