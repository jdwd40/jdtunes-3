'use client';

import Link from 'next/link';
import { Disc3, Play } from 'lucide-react';
import type { BrowseAlbum } from '@/lib/catalogue';
import { formatTotalDuration } from '@/lib/format';
import { usePlayer } from './player/PlayerProvider';

export function AlbumCard({ album, featured = false }: { album: BrowseAlbum; featured?: boolean }) {
  const { playAll, current, playing } = usePlayer();
  const isActive = !!current && album.tracks.some((t) => t.id === current.id);
  const canPlay = album.tracks.length > 0;

  return (
    <Link
      href={`/album/${album.slug}`}
      className={`group relative flex flex-col rounded-xl border bg-[var(--bg-elev)] p-3 transition hover:-translate-y-0.5 hover:bg-[var(--bg-elev2)] ${
        isActive ? 'border-[var(--accent)]/60' : 'border-[var(--border)] hover:border-[var(--border-light)]'
      }`}
    >
      <div className="relative mb-3 aspect-square overflow-hidden rounded-lg bg-[var(--surface)]">
        {album.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={album.coverUrl}
            alt={`${album.title} cover`}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[var(--text-dim)]">
            <Disc3 size={40} strokeWidth={1.5} />
          </div>
        )}

        <div className="absolute left-2 top-2 flex gap-1.5">
          {featured && (
            <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-contrast)]">
              Featured
            </span>
          )}
          {album.trackCount > 0 && (
            <span className="rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-[var(--text)] backdrop-blur">
              {album.trackCount} {album.trackCount === 1 ? 'track' : 'tracks'}
            </span>
          )}
        </div>

        {canPlay && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              playAll(album.tracks, 0);
            }}
            aria-label={`Play album ${album.title}`}
            title="Play album"
            className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] shadow-lg transition hover:bg-[var(--accent-hover)] sm:translate-y-1 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-visible:translate-y-0 sm:focus-visible:opacity-100"
          >
            <Play size={18} className="ml-0.5" />
          </button>
        )}
      </div>

      <h3 className={`truncate text-sm font-semibold ${isActive ? 'text-[var(--accent-light)]' : ''}`}>
        {album.title}
      </h3>
      <p className="truncate text-xs text-[var(--text-muted)]">{album.artistNames || 'Various artists'}</p>
      <p className="mt-0.5 truncate text-[11px] text-[var(--text-dim)]">
        {album.trackCount === 0
          ? 'No tracks yet'
          : `${album.trackCount} ${album.trackCount === 1 ? 'track' : 'tracks'}${
              album.durationSeconds > 0 ? ` · ${formatTotalDuration(album.durationSeconds)}` : ''
            }`}
        {isActive && playing ? ' · Playing' : ''}
      </p>
    </Link>
  );
}
