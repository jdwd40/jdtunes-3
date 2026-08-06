'use client';

import React, { useState } from 'react';
import { usePlayer } from './PlayerProvider';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  ListMusic,
  X,
  ArrowUp,
  ArrowDown,
  Trash2,
} from 'lucide-react';

export function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlayerBar() {
  const player = usePlayer();
  const [queueOpen, setQueueOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const { current, playing, position, duration, volume } = player;

  if (!current) return null;

  const artistNames = current.artists.map((a) => a.name).join(', ') || 'Unknown Artist';

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-[var(--border)] bg-[var(--player-bg)]/95 backdrop-blur">
      {queueOpen && (
        <div className="absolute bottom-full right-0 mb-2 mr-2 w-full max-w-md max-h-96 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] shadow-xl">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2">
            <h3 className="text-sm font-semibold">Queue ({player.queue.length})</h3>
            <div className="flex gap-2">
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
                  <button
                    className="flex-1 truncate text-left hover:text-[var(--accent-hover)]"
                    onClick={() => player.jumpTo(i)}
                  >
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
                  <button onClick={() => player.removeFromQueue(i)} aria-label="Remove from queue" className="text-[var(--text-muted)] hover:text-[var(--danger)]">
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
        max={duration || 0}
        step={0.1}
        value={Math.min(position, duration || position)}
        onChange={(e) => player.seek(parseFloat(e.target.value))}
        className="player-seek block h-1 w-full cursor-pointer accent-[var(--accent)]"
        aria-label="Seek"
      />

      <div className="flex items-center gap-3 px-3 py-2 sm:px-4">
        {current.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current.imageUrl} alt="" className="h-11 w-11 rounded object-cover" />
        ) : (
          <div className="h-11 w-11 rounded bg-[var(--surface)]" />
        )}
        <div className="min-w-0 flex-1 sm:max-w-xs">
          <a href={`/track/${current.id}`} className="block truncate text-sm font-medium hover:text-[var(--accent-hover)]">
            {current.title}
          </a>
          <span className="block truncate text-xs text-[var(--text-muted)]">{artistNames}</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          <button
            onClick={player.toggleShuffle}
            aria-label="Shuffle"
            className={player.shuffle ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}
          >
            <Shuffle size={17} />
          </button>
          <button onClick={player.prev} aria-label="Previous track" className="text-[var(--text-muted)] hover:text-[var(--text)]">
            <SkipBack size={19} />
          </button>
          <button
            onClick={player.togglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
          >
            {playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
          </button>
          <button onClick={player.next} aria-label="Next track" className="text-[var(--text-muted)] hover:text-[var(--text)]">
            <SkipForward size={19} />
          </button>
          <button
            onClick={player.cycleRepeat}
            aria-label={`Repeat: ${player.repeat}`}
            className={player.repeat !== 'off' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}
          >
            {player.repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </button>
        </div>

        <span className="hidden text-xs tabular-nums text-[var(--text-muted)] md:block">
          {formatTime(position)} / {formatTime(duration)}
        </span>

        <div className="hidden items-center gap-2 sm:flex">
          <button
            onClick={() => {
              setMuted(!muted);
              player.setVolume(muted ? 0.9 : 0);
            }}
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
          className={queueOpen ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}
        >
          <ListMusic size={18} />
        </button>
      </div>
    </div>
  );
}
