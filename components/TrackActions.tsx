'use client';

import { Play, ListPlus } from 'lucide-react';
import { usePlayer } from './player/PlayerProvider';
import type { QueueTrack } from '@/lib/catalogue';

export function PlayTrackButton({ track, size = 16, className = '' }: { track: QueueTrack; size?: number; className?: string }) {
  const { playTrack, current, playing } = usePlayer();
  const isCurrent = current?.id === track.id;
  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        playTrack(track);
      }}
      aria-label={`Play ${track.title}`}
      className={`flex items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] ${className}`}
    >
      <Play size={size} className={isCurrent && playing ? 'hidden' : 'ml-0.5'} />
      <span className={isCurrent && playing ? 'text-xs font-bold' : 'hidden'}>▮▮</span>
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
  const { playAll } = usePlayer();
  if (tracks.length === 0) return null;
  return (
    <button
      onClick={() => playAll(tracks, 0)}
      className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
    >
      <Play size={16} /> {label}
    </button>
  );
}
