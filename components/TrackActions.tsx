'use client';

import { ListPlus, Pause, Play } from 'lucide-react';
import { usePlayer } from './player/PlayerProvider';
import type { QueueTrack } from '@/lib/catalogue';

export function PlayTrackButton({
  track,
  size = 16,
  className = '',
  list,
  index,
}: {
  track: QueueTrack;
  size?: number;
  className?: string;
  /** Optional list context: playback continues through the rest of the list. */
  list?: QueueTrack[];
  index?: number;
}) {
  const { playTrack, playFromList, togglePlay, current, playing } = usePlayer();
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isCurrent) togglePlay();
        else if (list && list.length > 0 && index !== undefined) playFromList(list, index);
        else playTrack(track);
      }}
      aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
      className={`flex items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)] ${className}`}
    >
      {isPlaying ? <Pause size={size} /> : <Play size={size} className="ml-0.5" />}
    </button>
  );
}

export function AddToQueueButton({ track }: { track: QueueTrack }) {
  const { addToQueue } = usePlayer();
  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        addToQueue(track);
      }}
      aria-label={`Add ${track.title} to queue`}
      title="Add to queue"
      className="text-[var(--text-muted)] hover:text-[var(--accent-hover)]"
    >
      <ListPlus size={18} />
    </button>
  );
}

export function PlayAllButton({ tracks, label = 'Play all' }: { tracks: QueueTrack[]; label?: string }) {
  const { playAll, current, playing, togglePlay } = usePlayer();
  if (tracks.length === 0) return null;
  const isPlayingThis = playing && !!current && tracks.some((t) => t.id === current.id);

  return (
    <button
      type="button"
      onClick={() => (isPlayingThis ? togglePlay() : playAll(tracks, 0))}
      className="inline-flex w-fit items-center gap-2 rounded-full bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] shadow-lg shadow-[var(--accent)]/10 transition hover:bg-[var(--accent-hover)]"
    >
      {isPlayingThis ? (
        <>
          <Pause size={16} /> Pause
        </>
      ) : (
        <>
          <Play size={16} /> {label}
        </>
      )}
    </button>
  );
}
