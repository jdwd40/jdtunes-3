'use client';

import { useState } from 'react';
import type { QueueTrack } from '@/lib/catalogue';
import { buildBlockWindows, delayVectorCatalogueNo, DELAY_VECTOR_BLOCK } from '@/lib/delayvector';
import { formatDuration } from '@/lib/format';
import { usePlayer } from './player/PlayerProvider';

/**
 * THE BLOCK — the discography as a tower façade. Each lit window is a released
 * track (press it and it plays, queueing the rest of the signal log in order);
 * dark windows are unreleased flats and are purely presentational so keyboard
 * tab order only stops at real tracks, reading left-to-right, top-to-bottom.
 *
 * The mono "balcony rail" under the grid carries the catalogue line for the
 * hovered/focused window, and the flat currently playing gets the green lamp
 * (go-green is reserved for live/playing and nothing else).
 */
export function DelayVectorBlock({ tracks }: { tracks: QueueTrack[] }) {
  const { playFromList, togglePlay, current, playing } = usePlayer();
  const [railId, setRailId] = useState<string | null>(null);
  const windows = buildBlockWindows(tracks);

  if (tracks.length === 0) return null;

  const railTrack = tracks.find((t) => t.id === railId) ?? null;
  const railIndex = railTrack ? tracks.indexOf(railTrack) : -1;

  return (
    <div className="dv-block">
      <ul className="dv-block-grid" aria-label="The block — one window per transmission">
        {windows.map((w) => {
          if (w.kind === 'dark') {
            return (
              <li key={w.key} className="dv-window dv-window-dark" aria-hidden="true">
                <span className="dv-window-frame" />
              </li>
            );
          }
          const t = w.track;
          const isCurrent = current?.id === t.id;
          const isPlaying = isCurrent && playing;
          return (
            <li key={w.key} className={`dv-window dv-window-lit${isCurrent ? ' dv-window-current' : ''}`}>
              <button
                type="button"
                className="dv-window-button"
                aria-label={`${isPlaying ? 'Pause' : 'Play'} ${t.title} (${w.catalogueNo})`}
                aria-pressed={isCurrent}
                onClick={() => {
                  if (isCurrent) togglePlay();
                  else playFromList(tracks, w.index);
                }}
                onFocus={() => setRailId(t.id)}
                onBlur={() => setRailId((id) => (id === t.id ? null : id))}
                onMouseEnter={() => setRailId(t.id)}
                onMouseLeave={() => setRailId((id) => (id === t.id ? null : id))}
              >
                <span className="dv-window-frame" aria-hidden="true" />
                <span className={`dv-window-lamp${isPlaying ? ' dv-window-lamp-live' : ''}`} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="dv-block-rail" aria-live="polite">
        {railTrack
          ? `${delayVectorCatalogueNo(railIndex)} · ${railTrack.title.toUpperCase()} · ${
              railTrack.durationSeconds > 0 ? formatDuration(railTrack.durationSeconds) : '--:--'
            }`
          : DELAY_VECTOR_BLOCK.idleCaption}
      </p>
    </div>
  );
}
