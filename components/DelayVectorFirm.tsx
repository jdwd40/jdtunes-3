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
 */
export function DelayVectorFirm() {
  const [openKey, setOpenKey] = useState<string | null>(null);

  return (
    <ul className="dv-firm">
      {DELAY_VECTOR_MEMBERS.map((member) => {
        const open = openKey === member.key;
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="dv-card-portrait"
                  src={member.image}
                  alt={member.alt}
                  width={640}
                  height={800}
                  loading="lazy"
                  decoding="async"
                />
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
