'use client';

import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import type { QueueTrack } from '@/lib/catalogue';
import { formatDuration } from '@/lib/format';
import { usePlayer } from './player/PlayerProvider';

/** Animated bars shown on the row that is currently playing. */
function NowPlayingBars() {
  return (
    <span className="eq" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function TrackRow({
  track,
  index,
  list,
  showIndex = true,
}: {
  track: QueueTrack;
  /** Position of this track within `list`. */
  index?: number;
  /** List context: playing this row queues the whole list and continues in order. */
  list?: QueueTrack[];
  showIndex?: boolean;
}) {
  const { current, playing, playFromList, playTrack, togglePlay } = usePlayer();
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;

  const start = () => {
    if (isCurrent) {
      togglePlay();
      return;
    }
    if (list && list.length > 0 && index !== undefined) playFromList(list, index);
    else playTrack(track);
  };

  const artists = track.artists.length > 0 ? track.artists : null;

  return (
    <div
      className={`group flex items-center gap-3 px-3 py-2.5 transition-colors ${
        isCurrent ? 'bg-[var(--bg-elev2)]' : 'hover:bg-[var(--bg-elev2)]'
      }`}
    >
      {showIndex && index !== undefined && (
        <span className="flex w-6 shrink-0 justify-end text-sm tabular-nums text-[var(--text-dim)]">
          {isPlaying ? <NowPlayingBars /> : index + 1}
        </span>
      )}

      {track.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded object-cover" loading="lazy" />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-[var(--surface)] text-sm text-[var(--text-dim)]">
          ♪
        </div>
      )}

      <div className="min-w-0 flex-1">
        <Link
          href={`/track/${track.id}`}
          className={`block truncate text-sm font-medium ${
            isCurrent ? 'text-[var(--accent-light)]' : 'hover:text-[var(--accent-hover)]'
          }`}
        >
          {track.title}
        </Link>
        <span className="block truncate text-xs text-[var(--text-muted)]">
          {artists ? (
            artists.map((a, i) => (
              <span key={`${a.slug}-${i}`}>
                {i > 0 && ', '}
                <Link href={`/artist/${a.slug}`} className="hover:text-[var(--accent-hover)] hover:underline">
                  {a.name}
                </Link>
              </span>
            ))
          ) : (
            'Unknown Artist'
          )}
        </span>
      </div>

      {track.durationSeconds > 0 && (
        <span className="hidden shrink-0 text-xs tabular-nums text-[var(--text-dim)] sm:block">
          {formatDuration(track.durationSeconds)}
        </span>
      )}

      <button
        onClick={start}
        aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)] ${
          isCurrent ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
        }`}
      >
        {isPlaying ? <Pause size={14} /> : <Play size={14} className="ml-0.5" />}
      </button>
    </div>
  );
}

/**
 * A playable list of tracks. Starting any row replaces the queue with the whole
 * list so playback continues through the remaining tracks in order.
 */
export function TrackList({ tracks, numbered = true }: { tracks: QueueTrack[]; numbered?: boolean }) {
  return (
    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-elev)]">
      {tracks.map((t, i) => (
        <TrackRow key={`${t.id}-${i}`} track={t} index={i} list={tracks} showIndex={numbered} />
      ))}
    </div>
  );
}
