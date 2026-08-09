'use client';

import { useState } from 'react';
import { DELAY_VECTOR_FIRM, DELAY_VECTOR_MEMBERS } from '@/lib/delayvector';

/**
 * THE FIRM — the members as landing doors. Each door is a real <button> with
 * aria-expanded; opening it widens the gap and shows the portrait, the exact
 * user-supplied epithet and one cryptic line. JD's door (data-door='jd') never
 * resolves beyond the backlit silhouette — that is the whole characterisation.
 */
export function DelayVectorFirm() {
  const [openKey, setOpenKey] = useState<string | null>(null);

  return (
    <ul className="dv-firm">
      {DELAY_VECTOR_MEMBERS.map((member, i) => {
        const open = openKey === member.key;
        const doorNo = DELAY_VECTOR_FIRM.doorNumbers[i] ?? String(i + 1).padStart(2, '0');
        const panelId = `dv-door-panel-${member.key}`;
        return (
          <li key={member.key} className="dv-door" data-door={member.key} data-open={open}>
            <button
              type="button"
              className="dv-door-button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpenKey(open ? null : member.key)}
            >
              <span className="dv-door-slab" aria-hidden="true">
                <span className="dv-door-number">{doorNo}</span>
                <span className="dv-door-peephole" />
              </span>
              <span className="dv-door-action">
                {open ? DELAY_VECTOR_FIRM.closeLabel : DELAY_VECTOR_FIRM.openLabel} — {member.names.join(' · ')}
              </span>
            </button>
            <div id={panelId} className="dv-door-panel" hidden={!open}>
              <figure className="dv-door-figure">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={member.image} alt={member.alt} width={640} height={800} loading="lazy" decoding="async" />
                <figcaption className="dv-door-caption">
                  <span className="dv-door-names">{member.names.join(' · ')}</span>
                  <span className="dv-door-epithet">{member.epithet}</span>
                  <span className="dv-door-signal">{member.signal}</span>
                </figcaption>
              </figure>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
