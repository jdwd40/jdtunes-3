# JDTunes 3 — MVP Product Specification

## 1. Product Summary

JDTunes 3 is a polished, self-hosted music website for publishing and presenting original music.

Visitors can browse albums and curated playlists, stream tracks, watch optional YouTube videos, read lyrics, view comments, and download MP3 files without creating an account.

Invite-only registered listeners can favourite tracks, view local listening history, and comment on tracks.

The site owner is the sole content administrator. The admin area is a core part of the product and must be fast, polished, intuitive, and designed for frequent use.

---

## 2. MVP Goals

The MVP must provide:

- A polished public music-listening experience.
- Albums with manually ordered tracks.
- Administrator-created public playlists.
- A persistent music player with queue controls.
- Optional YouTube videos embedded on track pages.
- Invite-only listener accounts.
- Favourites, comments, and local listening history.
- A highly usable administration workspace.
- MP3 and image storage on the self-hosted Supabase server.
- Responsive desktop and mobile layouts.

The MVP must favour reliability and ease of administration over adding a large number of social features.

---

## 3. User Roles

### 3.1 Guest

A guest can:

- Browse tracks, artists, albums, and public playlists.
- Search tracks and artists.
- Stream published tracks.
- Watch embedded YouTube videos.
- Download MP3 files.
- View optional lyrics.
- View track comments.
- View public play and favourite counts.
- Open direct links to tracks, artists, albums, and playlists.

A guest cannot:

- Favourite tracks.
- Post comments.
- Access administration features.

### 3.2 Registered Listener

Registration is invite-only.

A registered listener can:

- Perform every guest action.
- Favourite and unfavourite tracks.
- View device-local listening history.
- Post comments on tracks.
- Edit and delete their own comments.
- Report comments.
- Delete their own account.

Registered listeners do not have public profiles and cannot create playlists in the MVP.

### 3.3 Administrator

There is one primary administrator: the site owner.

The administrator can:

- Upload and manage tracks.
- Create and manage artists.
- Create and arrange albums.
- Create and arrange public playlists.
- Manage homepage featured content.
- Create accounts and send invitations.
- Disable and re-enable user accounts.
- Moderate comments.
- View plays, favourites, downloads, and recent activity.
- Monitor JDTunes storage usage.

Public musician uploads and additional content administrators are outside the MVP.

---

## 4. Authentication and Accounts

JDTunes uses email-and-password authentication through the self-hosted Supabase service.

Requirements:

- Registration is invite-only.
- The administrator can create accounts manually.
- The administrator can send single-use invitation links.
- Password reset must be supported.
- No social login is required.
- Only essential account emails are required.
- Disabled users cannot sign in or perform protected actions.
- Users can delete their own account immediately.

When an account is deleted:

- Favourites are removed.
- User comments are removed or anonymised as required by database integrity.
- Personally identifying account data is removed.
- Aggregate usage statistics remain anonymous.

---

## 5. Tracks

Each track supports:

- Title.
- One or more linked artists.
- MP3 audio file.
- Dedicated track cover image.
- Optional genre.
- Optional plain-text lyrics.
- Optional description.
- Optional YouTube video ID.
- Duration.
- File size.
- Album memberships.
- Playlist memberships.
- Display ordering where relevant.
- Play count.
- Favourite count.
- Download count.
- Created and updated timestamps.

Required before publishing:

- Title.
- At least one artist.
- MP3 file.
- Track cover image.

Only MP3 audio is supported in the MVP.

Maximum upload size:

- 50 MB per MP3 file.

The application should read available MP3 metadata automatically, including:

- Title.
- Artist.
- Album.
- Duration.
- Track number.

Imported metadata may be edited by the administrator.

Uploads publish immediately after validation and successful processing.

There is no draft or archive state in the MVP. A track is either published or permanently deleted.

Permanent deletion must clearly warn the administrator and remove the track's audio, cover, comments, favourites, and album or playlist links safely.

---

## 6. Artists

JDTunes supports reusable artist profiles and collaborations.

A track can be linked to multiple artists.

Each artist page contains:

- Artist name.
- Artist image.
- Biography.
- Associated tracks.
- Associated albums.

Artists can be manually featured on the homepage.

Only the administrator can create or edit artist profiles.

---

## 7. Albums

The MVP uses albums rather than a generic release system.

Each album contains:

- Title.
- Cover image.
- Ordered track list.
- Public shareable page.
- Manual display position for album listings.

A track may appear on more than one album.

The administrator can:

- Create, rename, and delete albums.
- Upload or replace album artwork.
- Add and remove tracks.
- Drag tracks into an album.
- Reorder album tracks with drag-and-drop.
- Reorder albums with drag-and-drop.
- Feature selected albums on the homepage.

Deleting an album must not delete its tracks unless the administrator separately deletes those tracks.

Album descriptions, release dates, album genres, and credit systems are outside the MVP.

---

## 8. Administrator-Created Playlists

Only the administrator creates playlists in the MVP.

Playlists are public curated collections.

Each playlist contains:

- Title.
- Optional cover image.
- Ordered track list.
- Public shareable page.
- Manual display position.
- Featured state.

The administrator can:

- Create, rename, and delete playlists.
- Add and remove tracks.
- Drag tracks into playlists.
- Reorder tracks with drag-and-drop.
- Reorder playlists with drag-and-drop.
- Feature selected playlists on the homepage.

Deleting a playlist must not delete its tracks.

User-created, private, and collaborative playlists are deferred beyond the MVP.

---

## 9. Music Player

JDTunes must include a persistent music player that remains available while navigating the application.

Controls:

- Play and pause.
- Previous and next track.
- Seek bar.
- Current time and total duration.
- Volume.
- Shuffle.
- Repeat.
- Queue access.

Queue behaviour:

- The next queued track starts automatically.
- Listeners can add tracks to the queue.
- Listeners can remove queued tracks.
- Listeners can reorder the queue.

Local persistence:

- Remember the current track and playback position.
- Keep listening history locally on the device.
- Cross-device queue and history synchronisation are not required.

The player must respect browser autoplay restrictions and work well on desktop and mobile browsers.

A native application and installable PWA are outside the MVP.

---

## 10. YouTube Videos

Each track can have one optional YouTube video.

Requirements:

- Store a validated YouTube video ID or canonical reference.
- Embed the video directly on the track detail page.
- Do not download, proxy, or store YouTube video files.
- Starting a YouTube video pauses active audio playback.
- Starting audio pauses an active YouTube player.
- Standard YouTube fullscreen controls remain available.

---

## 11. Track Detail Pages

Every track has a dedicated public page containing:

- Cover image.
- Track title.
- Linked artists.
- Audio controls.
- Genre when available.
- Description when available.
- Plain-text lyrics when available.
- Embedded YouTube video when available.
- Play count.
- Favourite count.
- Download action.
- Flat comment list.

Pages should include appropriate metadata for browser titles, link previews, and search engines.

---

## 12. Search and Discovery

Search covers:

- Track titles.
- Artist names.

Album and playlist search is outside the MVP.

The homepage contains a balanced mixture of:

- Manually featured tracks.
- Manually featured artists.
- Manually featured albums.
- Manually featured playlists.
- Latest tracks.
- Manually selected popular content.

Popularity is controlled by the administrator rather than calculated automatically.

---

## 13. Favourites and Listening History

Registered listeners can favourite and unfavourite tracks.

Favourite counts are public.

Listening history:

- Is stored locally in the browser.
- Does not synchronise across devices.
- May be lost if browser storage is cleared.
- Shows recently played tracks.

Play counts include guests and registered listeners.

The implementation must prevent obvious rapid repeated requests from artificially inflating play counts.

---

## 14. Downloads

Anyone can download published MP3 files.

Requirements:

- Each valid download increments the track download count.
- Downloads use meaningful filenames based on artist and track names.
- Unsafe filename characters are removed.
- The administrator can view per-track download statistics.

---

## 15. Comments

Comments appear only on track pages.

Requirements:

- Only registered listeners can comment.
- Comments appear immediately without preapproval.
- Comments are flat; replies and threads are not supported.
- Users can edit and delete their own comments.
- The administrator can remove comments.
- Users can report comments.
- A reported comment becomes invisible to ordinary users until reviewed.
- The administrator can restore or permanently delete a reported comment.
- Basic rate limiting and spam protection are required.

---

## 16. Administration Experience

The administration area is a first-class product feature and must not feel like a raw database editor.

It must be polished, clear, responsive, and efficient for frequent use.

### 16.1 Navigation

Provide clear sections for:

- Dashboard.
- Tracks.
- Artists.
- Albums.
- Playlists.
- Users and invitations.
- Comments and reports.
- Analytics.
- Storage status.

### 16.2 Interaction Design

The admin interface must support:

- Drag-and-drop album ordering.
- Drag-and-drop playlist ordering.
- Drag-and-drop track ordering inside albums.
- Drag-and-drop track ordering inside playlists.
- Dragging tracks from a searchable library into albums or playlists.
- Clear drop targets and visible insertion positions.
- Fast inline editing where practical.
- Cover previews.
- Search and filtering for track collections.
- Immediate visual feedback after actions.
- Visible save state and unsaved-change warnings.
- Undo or easy recovery for non-destructive arrangement actions where practical.
- Confirmation before destructive actions.
- Useful loading, success, empty, and error states.

Album and playlist organisation should be possible primarily from one workspace without repeatedly opening separate edit pages.

### 16.3 Track Uploads

Support:

- Single MP3 upload.
- Batch MP3 upload.
- Upload progress per file.
- Clear success and failure reporting.
- Automatic metadata extraction.
- Metadata review and correction.
- Cover upload and preview.
- Artist assignment.
- Album assignment.
- Optional YouTube video assignment.
- Optional lyrics editing.

For batch uploads:

- The administrator selects the target album first.
- Files are uploaded into that album.
- Metadata is extracted automatically.
- Tracks can be reordered immediately afterward.

### 16.4 Desktop and Mobile

The admin experience should be desktop-first for productivity but remain usable on mobile.

Touch drag-and-drop must have a practical alternative such as move controls where browser behaviour is unreliable.

---

## 17. Analytics

The admin dashboard should show:

- Total plays.
- Plays per track.
- Favourite count per track.
- Download count per track.
- Recent play activity.
- Recent favourite activity.
- Recent download activity.

Public users may see:

- Play counts.
- Favourite counts.

Detailed personal surveillance and extensive user-level listening analytics are outside the MVP.

---

## 18. Visual Design

The public and administrative interfaces should use a dark, modern music-streaming style.

Requirements:

- Strong artwork presentation.
- Clear typography.
- Accessible contrast.
- Visible keyboard focus.
- Touch-friendly controls.
- Responsive layouts.
- Minimal clutter.
- Consistent track, artist, album, and playlist cards.
- Polished loading, empty, error, and success states.

The admin section should share the product's visual quality while prioritising efficiency and clarity.

---

## 19. Storage and Infrastructure

Target architecture:

- Application deployed through the Hermes autobuild system.
- Self-hosted Supabase Postgres for application data.
- Self-hosted Supabase Auth for accounts.
- Self-hosted Supabase Storage for MP3 and image files.
- YouTube iframe embeds for videos.

Do not:

- Store audio binaries in PostgreSQL.
- Deploy another PostgreSQL server.
- Deploy another Supabase instance.
- Store YouTube video files.
- Commit service-role keys or credentials.

Suggested storage buckets:

- `jdtunes-audio`
- `jdtunes-images`

The database should store object paths rather than fixed complete URLs.

Validate file type and size server-side.

Only authorised admin operations may upload, replace, move, or delete storage objects.

JDTunes has a target storage budget of 50 GB.

Admin warnings should appear around:

- 40 GB used.
- 47 GB used.

The 50 GB target is an application budget, not necessarily a separate disk partition.

---

## 20. Security and Reliability

Requirements:

- Supabase Row Level Security for protected data.
- Public read access only where intended.
- Admin-only content mutation.
- No service-role credentials in browser code.
- Server-side validation for uploads and metadata.
- Rate limiting for authentication, comments, play counting, and downloads where appropriate.
- Safe destructive-action confirmation.
- Sanitised filenames and text inputs.
- Secure invitation and password-reset flows.
- Clear handling of expired or invalid sessions.
- No committed secrets.

---

## 21. MVP Completion Criteria

The MVP is complete when:

- Guests can browse, search, stream, and download music.
- Artists and albums have public pages.
- Administrator-created playlists have public pages.
- Audio playback, queue controls, shuffle, and repeat work.
- YouTube videos work and coordinate correctly with audio playback.
- Invite-only authentication works.
- Registered listeners can favourite tracks and comment.
- Local listening history works.
- Comment reporting and moderation work.
- The administrator can upload one or many MP3 files.
- MP3 metadata extraction works.
- The administrator can manage artists and track metadata.
- Albums and playlists can be arranged with polished drag-and-drop tools.
- Tracks can be dragged into albums and playlists and reordered easily.
- Homepage featured content can be controlled manually.
- Public and admin statistics work.
- Storage permissions prevent unauthorised writes.
- The app passes linting, type checking, tests, and production build.
- The release candidate runs successfully through the Hermes internal deployment process.

---

## 22. Explicitly Outside the MVP

- Open public registration.
- Public user profiles.
- User-created playlists.
- Private user playlists.
- Collaborative playlists.
- Musician uploads.
- Multiple administrators.
- Threaded comment replies.
- WAV and FLAC support.
- Native mobile apps.
- Installable PWA support.
- Recommendation algorithms.
- Automatically calculated popularity rankings.
- Cross-device listening history.
- Scheduled publishing.
- Draft or archived tracks.
- Marketing email notifications.
- Detailed user-level analytics.
- Generic releases other than albums.
