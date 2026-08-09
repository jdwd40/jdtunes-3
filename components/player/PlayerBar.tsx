'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  ListMusic,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePlayer, usePlayerProgress } from './PlayerProvider';
import { formatTime } from '@/lib/format';

export { formatTime };

export function PlayerBar() {
  const player = usePlayer();
  const { position, duration } = usePlayerProgress();
  const [queueOpen, setQueueOpen] = useState(false);
  const { current, playing, volume } = player;
  // Remember the last audible level so unmuting restores it.
  const lastVolumeRef = useRef(volume || 0.9);
  useEffect(() => {
    if (volume > 0) lastVolumeRef.current = volume;
  }, [volume]);

  if (!current) return null;

  const artistNames = current.artists.map((a) => a.name).join(', ') || 'Unknown Artist';
  const seekMax = duration || current.durationSeconds || 0;

  return (
    <div className="player-bar fixed bottom-0 left-0 right-0 z-50 border-t border-[var(--border)] bg-[var(--player-bg)]/95 backdrop-blur">
      {queueOpen && (
        <div className="absolute bottom-full right-0 mb-2 max-h-80 w-full overflow-y-auto rounded-t-xl border border-[var(--border)] bg-[var(--bg-elev)] shadow-2xl sm:mr-2 sm:max-h-96 sm:w-[26rem] sm:rounded-xl">
          <div className="sticky top-0 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-elev)] px-4 py-2">
            <h3 className="text-sm font-semibold">Queue ({player.queue.length})</h3>
            <div className="flex items-center gap-3">
              <button
                onClick={player.clearQueue}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--danger)]"
                aria-label="Clear queue"
              >
                Clear
              </button>
              <button onClick={() => setQueueOpen(false)} aria-label="Close queue">
                <X size={16} />
              </button>
            </div>
          </div>
          {player.queue.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">Queue is empty.</p>
          ) : (
            <ul>
              {player.queue.map((t, i) => (
                <li
                  key={`${t.id}-${i}`}
                  className={`flex items-center gap-2 px-3 py-2 text-sm ${
                    i === player.index ? 'bg-[var(--surface)] text-[var(--accent-light)]' : ''
                  }`}
                >
                  <span className="w-4 shrink-0 text-center text-xs text-[var(--text-dim)]">
                    {i === player.index && playing ? (
                      <span className="eq" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                    ) : (
                      i + 1
                    )}
                  </span>
                  <button className="flex-1 truncate text-left hover:text-[var(--accent-hover)]" onClick={() => player.jumpTo(i)}>
                    {t.title} <span className="text-[var(--text-dim)]">— {t.artists.map((a) => a.name).join(', ')}</span>
                  </button>
                  <button onClick={() => player.moveInQueue(i, i - 1)} disabled={i === 0} aria-label="Move up" className="disabled:opacity-30">
                    <ArrowUp size={14} />
                  </button>
                  <button
                    onClick={() => player.moveInQueue(i, i + 1)}
                    disabled={i === player.queue.length - 1}
                    aria-label="Move down"
                    className="disabled:opacity-30"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    onClick={() => player.removeFromQueue(i)}
                    aria-label="Remove from queue"
                    className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Seek bar */}
      <input
        type="range"
        min={0}
        max={seekMax}
        step={0.1}
        value={Math.min(position, seekMax || position)}
        onChange={(e) => player.seek(parseFloat(e.target.value))}
        disabled={seekMax === 0}
        className="player-seek block h-1 w-full cursor-pointer accent-[var(--accent)]"
        aria-label="Seek"
      />

      <div className="flex items-center gap-2 px-2 py-2 sm:gap-3 sm:px-4">
        {current.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded object-cover" />
        ) : (
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-[var(--surface)] text-[var(--text-dim)]">
            <Music2 size={18} />
          </div>
        )}

        <div className="min-w-0 flex-1 sm:max-w-xs">
          <Link href={`/track/${current.id}`} className="block truncate text-sm font-medium hover:text-[var(--accent-hover)]">
            {current.title}
          </Link>
          <span className="block truncate text-xs text-[var(--text-muted)]">{artistNames}</span>
          <span className="block text-[11px] tabular-nums text-[var(--text-dim)] md:hidden">
            {formatTime(position)} / {formatTime(seekMax)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            onClick={player.toggleShuffle}
            aria-label="Shuffle"
            className={`hidden sm:block ${player.shuffle ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}
          >
            <Shuffle size={17} />
          </button>
          <button onClick={player.prev} aria-label="Previous track" className="text-[var(--text-muted)] hover:text-[var(--text)]">
            <SkipBack size={19} />
          </button>
          <button
            onClick={player.togglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] transition hover:bg-[var(--accent-hover)]"
          >
            {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
          </button>
          <button onClick={player.next} aria-label="Next track" className="text-[var(--text-muted)] hover:text-[var(--text)]">
            <SkipForward size={19} />
          </button>
          <button
            onClick={player.cycleRepeat}
            aria-label={`Repeat: ${player.repeat}`}
            className={`hidden sm:block ${player.repeat !== 'off' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}
          >
            {player.repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </button>
        </div>

        <span className="hidden shrink-0 text-xs tabular-nums text-[var(--text-muted)] md:block">
          {formatTime(position)} / {formatTime(seekMax)}
        </span>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <button
            onClick={() => player.setVolume(volume === 0 ? lastVolumeRef.current || 0.9 : 0)}
            aria-label={volume === 0 ? 'Unmute' : 'Mute'}
            className="text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            {volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => player.setVolume(parseFloat(e.target.value))}
            className="h-1 w-20 cursor-pointer accent-[var(--accent)]"
            aria-label="Volume"
          />
        </div>

        <button
          onClick={() => setQueueOpen(!queueOpen)}
          aria-label="Toggle queue"
          className={`shrink-0 ${queueOpen ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}
        >
          <ListMusic size={18} />
        </button>
      </div>
    </div>
  );
}
