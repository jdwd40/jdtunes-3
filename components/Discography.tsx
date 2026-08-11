'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Disc3 } from 'lucide-react';
import type { BrowseAlbum } from '@/lib/catalogue';
import { formatTotalDuration } from '@/lib/format';
import { TrackList } from './TrackList';
import { PlayAllButton } from './TrackActions';

/**
 * Public discography (issue #13): one prominent selected album — artwork,
 * title, metadata, complete ordered track listing and Play Album — with the
 * other releases clearly visible and selectable underneath. Selection is
 * local state only, so switching releases never touches the player queue;
 * playback starts when the visitor presses Play Album or a track row.
 *
 * Theming is inherited from the active site's CSS variables, so Freqdom,
 * K-LUV and Delay Vector each keep their identity; callers pass a className
 * hook (e.g. `kluv-discography`, `dv-discography`) for the small per-site
 * flavour rules in globals.css. `defaultAlbumId` is the seam for issue #14's
 * persistent featured-album setting — the server can pass it once that
 * setting exists, without any change to this component's shape.
 */
export function Discography({
  albums,
  featuredIds,
  defaultAlbumId,
  className = '',
  selectorHeading = 'More releases',
}: {
  /** Albums in display order (featured first, then admin order). */
  albums: BrowseAlbum[];
  featuredIds?: ReadonlySet<string>;
  /** Optional server-supplied default selection (issue #14 seam). */
  defaultAlbumId?: string;
  /** Site hook for scoped flavour rules, e.g. `kluv-discography`. */
  className?: string;
  /** Heading over the selector of other/previous releases. */
  selectorHeading?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    defaultAlbumId && albums.some((a) => a.id === defaultAlbumId)
      ? defaultAlbumId
      : (albums[0]?.id ?? null),
  );
  if (albums.length === 0) return null;

  const selected = albums.find((a) => a.id === selectedId) ?? albums[0];
  const titleId = `discography-selected-title-${selected.id}`;
  const selectedFeatured = featuredIds?.has(selected.id) ?? false;

  return (
    <div className={`discography space-y-6 ${className}`}>
      {/* Selected release — the prominent current album. */}
      <article
        aria-labelledby={titleId}
        className="discography-selected rounded-2xl border border-[var(--border)] bg-[var(--bg-elev)] p-4 sm:p-6"
      >
        <div className="mb-5 flex flex-col gap-5 sm:flex-row sm:items-end">
          <div className="relative aspect-square w-full max-w-[240px] shrink-0 overflow-hidden rounded-xl bg-[var(--surface)] shadow-2xl">
            {selected.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selected.coverUrl}
                alt={`${selected.title} cover`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[var(--text-dim)]">
                <Disc3 size={64} strokeWidth={1.25} />
              </div>
            )}
            {selectedFeatured && (
              <span className="absolute left-2 top-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-contrast)]">
                Featured
              </span>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <span className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">
              Album
            </span>
            <h3
              id={titleId}
              className="discography-selected-title text-2xl font-bold tracking-tight sm:text-3xl"
            >
              {selected.title}
            </h3>
            <p className="text-sm text-[var(--text-muted)]">
              {selected.artistNames || 'Various artists'}
            </p>
            <p className="text-xs text-[var(--text-dim)]">
              {selected.trackCount === 0
                ? 'No tracks yet'
                : `${selected.trackCount} ${selected.trackCount === 1 ? 'track' : 'tracks'}${
                    selected.durationSeconds > 0
                      ? ` · ${formatTotalDuration(selected.durationSeconds)}`
                      : ''
                  }`}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {selected.tracks.length > 0 && (
                <PlayAllButton tracks={selected.tracks} label="Play album" />
              )}
              <Link
                href={`/album/${selected.slug}`}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] transition hover:text-[var(--accent-hover)]"
              >
                Open album page
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        {selected.tracks.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-center text-sm text-[var(--text-muted)]">
            This album has no tracks yet — tracks added to it will appear here in order.
          </p>
        ) : (
          <TrackList tracks={selected.tracks} />
        )}
      </article>

      {/* Other/previous releases — always visible, one press to select. */}
      {albums.length > 1 && (
        <div className="discography-selector">
          <h3 className="discography-selector-heading mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {selectorHeading}
          </h3>
          <ul
            role="list"
            aria-label="Select a release"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5"
          >
            {albums.map((album) => {
              const isSelected = album.id === selected.id;
              return (
                <li key={album.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(album.id)}
                    aria-pressed={isSelected}
                    aria-label={
                      isSelected ? `${album.title}, currently selected` : `Show ${album.title}`
                    }
                    className={`group flex w-full flex-col rounded-xl border bg-[var(--bg-elev)] p-3 text-left transition hover:-translate-y-0.5 hover:bg-[var(--bg-elev2)] ${
                      isSelected
                        ? 'border-[var(--accent)] shadow-[0_0_0_1px_var(--accent)]'
                        : 'border-[var(--border)] hover:border-[var(--border-light)]'
                    }`}
                  >
                    <span className="relative mb-2 block aspect-square overflow-hidden rounded-lg bg-[var(--surface)]">
                      {album.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={album.coverUrl}
                          alt=""
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                          loading="lazy"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[var(--text-dim)]">
                          <Disc3 size={32} strokeWidth={1.5} />
                        </span>
                      )}
                      {isSelected && (
                        <span className="absolute left-2 top-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-contrast)]">
                          Selected
                        </span>
                      )}
                    </span>
                    <span
                      className={`block truncate text-sm font-semibold ${
                        isSelected ? 'text-[var(--accent-light)]' : ''
                      }`}
                    >
                      {album.title}
                    </span>
                    <span className="block truncate text-xs text-[var(--text-muted)]">
                      {album.artistNames || 'Various artists'}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[var(--text-dim)]">
                      {album.trackCount === 0
                        ? 'No tracks yet'
                        : `${album.trackCount} ${album.trackCount === 1 ? 'track' : 'tracks'}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
