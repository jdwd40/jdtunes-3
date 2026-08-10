'use client';

import { Pause, Play } from 'lucide-react';
import type { QueueTrack } from '@/lib/catalogue';
import { buildBlockRows, delayVectorUnreleasedLine } from '@/lib/delayvector';
import { formatDuration } from '@/lib/format';
import { usePlayer } from './player/PlayerProvider';

/**
 * THE BLOCK — the discography as a tower of labelled floors. Every released
 * track is a full-width row carrying its catalogue number, title, duration
 * and an explicit play affordance, so the section can never be mistaken for a
 * grid of empty blocks (touch devices have no hover to reveal hidden copy).
 *
 * Pressing a row plays that track and queues the rest of the signal log in
 * order; pressing the current row toggles pause. The flats still being
 * written are one compact mono caption line beneath the list — never empty
 * placeholder slabs. The row currently playing gets the green lamp (go-green
 * is reserved for live/playing and nothing else).
 */
export function DelayVectorBlock({ tracks }: { tracks: QueueTrack[] }) {
  const { playFromList, togglePlay, current, playing } = usePlayer();
  const { rows, unreleased } = buildBlockRows(tracks);

  if (tracks.length === 0) return null;

  return (
    <div className="dv-block">
      <ul className="dv-block-list" aria-label="The block — one lit floor per transmission">
        {rows.map((row) => {
          const t = row.track;
          const isCurrent = current?.id === t.id;
          const isPlaying = isCurrent && playing;
          return (
            <li key={row.key} className={`dv-block-row${isCurrent ? ' dv-block-row-current' : ''}`}>
              <button
                type="button"
                className="dv-block-play"
                aria-label={`${isPlaying ? 'Pause' : 'Play'} ${t.title} (${row.catalogueNo})`}
                aria-pressed={isCurrent}
                onClick={() => {
                  if (isCurrent) togglePlay();
                  else playFromList(tracks, row.index);
                }}
              >
                <span className={`dv-block-lamp${isPlaying ? ' dv-block-lamp-live' : ''}`} aria-hidden="true" />
                <span className="dv-block-catno">{row.catalogueNo}</span>
                <span className="dv-block-title">{t.title}</span>
                <span className="dv-block-duration">
                  {t.durationSeconds > 0 ? formatDuration(t.durationSeconds) : '--:--'}
                </span>
                <span className="dv-block-action" aria-hidden="true">
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {unreleased > 0 && (
        <p className="dv-block-unreleased" aria-label={delayVectorUnreleasedLine(unreleased)}>
          {delayVectorUnreleasedLine(unreleased)}
        </p>
      )}
    </div>
  );
}
