'use client';

import { useState } from 'react';
import { DELAY_VECTOR_FIRM, DELAY_VECTOR_MEMBERS } from '@/lib/delayvector';

/**
 * THE FIRM / MEET THE CREW — an obvious portrait card grid. Every card leads
 * with the member's real bundled portrait (it fills most of the card and is
 * visible by default), followed by the name, the exact user-supplied epithet
 * and an explicit VIEW SIGNAL action. The whole card is a real <button> with
 * aria-expanded/aria-controls; pressing it reveals the signal copy in an
 * expanded panel beneath the card. The portrait is never hidden, swapped or
 * dimmed — opening a card only adds copy. JD's portrait stays the silhouette;
 * that is the characterisation, not a missing image.
 *
 * Portraits load eagerly (never lazy): the crew cards sit near the fold and a
 * lazy portrait can paint as a blank slab in the first viewport. If an image
 * genuinely fails, the card swaps to a labelled fallback (initial + note) so
 * it still reads as a person, not a broken empty block.
 */
export function DelayVectorFirm() {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(new Set());

  return (
    <ul className="dv-firm">
      {DELAY_VECTOR_MEMBERS.map((member) => {
        const open = openKey === member.key;
        const failed = failedKeys.has(member.key);
        const panelId = `dv-card-panel-${member.key}`;
        return (
          <li key={member.key} className="dv-card" data-member={member.key} data-open={open}>
            <button
              type="button"
              className="dv-card-button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpenKey(open ? null : member.key)}
            >
              <span className="dv-card-media">
                {failed ? (
                  <span className="dv-card-fallback" role="img" aria-label={member.alt}>
                    <span className="dv-card-fallback-initial" aria-hidden="true">
                      {member.names[0].charAt(0)}
                    </span>
                    <span className="dv-card-fallback-note">PORTRAIT OFFLINE — SIGNAL INTACT</span>
                  </span>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    className="dv-card-portrait"
                    src={member.image}
                    alt={member.alt}
                    width={640}
                    height={800}
                    loading="eager"
                    decoding="async"
                    onError={() =>
                      setFailedKeys((prev) => (prev.has(member.key) ? prev : new Set(prev).add(member.key)))
                    }
                  />
                )}
              </span>
              <span className="dv-card-id">
                <span className="dv-card-names">{member.names.join(' · ')}</span>
                <span className="dv-card-epithet">{member.epithet}</span>
              </span>
              <span className="dv-card-action">
                <span>{open ? DELAY_VECTOR_FIRM.closeLabel : DELAY_VECTOR_FIRM.openLabel}</span>
                <span className="dv-card-arrow" aria-hidden="true">
                  {open ? '▲' : '→'}
                </span>
              </span>
            </button>
            <div id={panelId} className="dv-card-panel" hidden={!open}>
              <p className="dv-card-panel-kicker">{DELAY_VECTOR_FIRM.signalKicker}</p>
              <p className="dv-card-signal">{member.signal}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
