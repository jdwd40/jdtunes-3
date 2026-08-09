'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  readSignalLockSeen,
  readStoredReduceFlash,
  writeSignalLockSeen,
} from '@/lib/delayvector-state';

/** The lamp pulse runs at 174bpm (2.9Hz) — deliberately under the 3Hz photosensitivity floor. */
const LOCK_HOLD_MS = 1300; // total overlay life, well under the 1.5s budget
const LOCK_TEXT_SWITCH_MS = 690; // half a bar at 174bpm: ACQUIRING… → LOCK

/**
 * SIGNAL LOCK — first-visit preloader for the Delay Vector site. Black screen,
 * the green lamp, mono text. Auto-dismisses in under 1.5s, is skippable with a
 * button or Escape, never returns after the first visit (localStorage), and
 * never shows at all for reduced-motion or reduce-flash users.
 */
export function DelayVectorSignalLock() {
  // `null` = not yet decided (SSR/first render); true/false once storage is read.
  const [visible, setVisible] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(false);

  const dismiss = useCallback(() => {
    writeSignalLockSeen(window.localStorage);
    setVisible(false);
  }, []);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reducedFlash = readStoredReduceFlash(window.localStorage);
    if (reducedMotion || reducedFlash || readSignalLockSeen(window.localStorage)) {
      // Never trap reduced-motion/reduce-flash users, and never repeat: the
      // overlay simply never appears (visible stays null → renders nothing).
      writeSignalLockSeen(window.localStorage);
      return;
    }
    const showTimer = window.setTimeout(() => setVisible(true), 0);
    const textTimer = window.setTimeout(() => setLocked(true), LOCK_TEXT_SWITCH_MS);
    const hideTimer = window.setTimeout(dismiss, LOCK_HOLD_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(textTimer);
      window.clearTimeout(hideTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [dismiss]);

  if (!visible) return null;

  return (
    <div className="dv-signal-lock" role="dialog" aria-modal="true" aria-label="Acquiring signal">
      <span className="dv-signal-lamp" aria-hidden="true" />
      <p className="dv-signal-text">{locked ? 'LOCK' : 'ACQUIRING SIGNAL…'}</p>
      <button type="button" onClick={dismiss} className="dv-signal-skip">
        Skip
      </button>
    </div>
  );
}
