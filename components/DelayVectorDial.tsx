'use client';

import { useCallback, useEffect, useState } from 'react';
import { DELAY_VECTOR_DIAL } from '@/lib/delayvector';
import {
  DV_DIAL_ATTR,
  DV_FLASH_ATTR,
  DV_FLASH_REDUCED,
  flipDialState,
  readStoredDialState,
  readStoredReduceFlash,
  writeStoredDialState,
  writeStoredReduceFlash,
  type DelayVectorDialState,
} from '@/lib/delayvector-state';

/**
 * THE DIAL — the persistent Monday↔Saturday "state of the night" control.
 * Rendered only for the delayvector site (see app/layout.tsx). It stamps
 * data-dv-state / data-dv-flash on <html>; every visual consequence lives in
 * globals.css under html[data-site='delayvector'][data-dv-state=…], so the
 * whole site scrubs between skins from one attribute.
 *
 * The round dial is a real <button aria-pressed> — it IS the plain toggle for
 * keyboard/AT users. State persists in localStorage and is restored pre-paint
 * by the inline script in the root layout.
 */
export function DelayVectorDial() {
  // SSR + first client render agree on the default; the effect syncs the
  // persisted value before paint (state script already set the attribute).
  const [state, setState] = useState<DelayVectorDialState>('monday');
  const [reduceFlash, setReduceFlash] = useState(false);

  useEffect(() => {
    // Defer the storage sync one tick: the pre-paint script in the root layout
    // has already stamped the correct data attributes on <html>, so this only
    // aligns the button label/aria state (and stays out of the effect body to
    // avoid cascading renders).
    const id = window.setTimeout(() => {
      setState(readStoredDialState(window.localStorage));
      setReduceFlash(readStoredReduceFlash(window.localStorage));
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const toggleState = useCallback(() => {
    setState((prev) => {
      const next = flipDialState(prev);
      document.documentElement.dataset[DV_DIAL_ATTR] = next;
      writeStoredDialState(window.localStorage, next);
      return next;
    });
  }, []);

  const toggleFlash = useCallback(() => {
    setReduceFlash((prev) => {
      const next = !prev;
      if (next) document.documentElement.dataset[DV_FLASH_ATTR] = DV_FLASH_REDUCED;
      else delete document.documentElement.dataset[DV_FLASH_ATTR];
      writeStoredReduceFlash(window.localStorage, next);
      return next;
    });
  }, []);

  const isSaturday = state === 'saturday';

  return (
    <div className="dv-dock" role="group" aria-label={DELAY_VECTOR_DIAL.label}>
      <button
        type="button"
        onClick={toggleFlash}
        aria-pressed={reduceFlash}
        title={DELAY_VECTOR_DIAL.reduceFlashHint}
        className="dv-flash-toggle"
      >
        {DELAY_VECTOR_DIAL.reduceFlash}
      </button>
      <button
        type="button"
        onClick={toggleState}
        aria-pressed={isSaturday}
        aria-label={`${DELAY_VECTOR_DIAL.label}: currently ${state}. Activate for ${flipDialState(state)}.`}
        title={DELAY_VECTOR_DIAL.hint}
        className="dv-dial"
        data-state={state}
      >
        <span className="dv-dial-globe" aria-hidden="true">
          <span className="dv-dial-lamp" />
        </span>
        <span className="dv-dial-label">{isSaturday ? DELAY_VECTOR_DIAL.saturday : DELAY_VECTOR_DIAL.monday}</span>
      </button>
    </div>
  );
}
