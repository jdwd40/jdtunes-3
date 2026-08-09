/**
 * Delay Vector "state of the night" helpers.
 *
 * Pure, dependency-free logic for the Monday/Saturday dial, the reduce-flash
 * preference and the first-visit signal lock. The client components
 * (components/DelayVectorDial.tsx, components/DelayVectorSignalLock.tsx) and
 * the pre-paint inline script in app/layout.tsx all share these constants so
 * the storage keys and parsing rules can never drift apart.
 *
 * Tests: tests/delayvector-state.test.ts.
 */

/** The two states of the night. Monday is the default (the site "comes up" to Saturday). */
export const DV_DIAL_STATES = ['monday', 'saturday'] as const;
export type DelayVectorDialState = (typeof DV_DIAL_STATES)[number];

export const DV_DIAL_DEFAULT: DelayVectorDialState = 'monday';

/** localStorage keys (freqdom:* namespace, matching the existing player keys). */
export const DV_DIAL_STORAGE_KEY = 'freqdom:dv-dial';
export const DV_FLASH_STORAGE_KEY = 'freqdom:dv-reduce-flash';
export const DV_SIGNAL_LOCK_KEY = 'freqdom:dv-signal-lock';

/** <html> data attributes the CSS keys off. */
export const DV_DIAL_ATTR = 'dvState';
export const DV_FLASH_ATTR = 'dvFlash';
export const DV_FLASH_REDUCED = 'reduced';

/** Parse a persisted dial value. Unknown/garbage values return null so callers fall back. */
export function parseDialState(value: unknown): DelayVectorDialState | null {
  if (value === 'monday' || value === 'saturday') return value;
  return null;
}

/** Resolve any persisted value to a concrete state, defaulting to Monday. */
export function normaliseDialState(value: unknown): DelayVectorDialState {
  return parseDialState(value) ?? DV_DIAL_DEFAULT;
}

/** The other state — used by the dial toggle. */
export function flipDialState(state: DelayVectorDialState): DelayVectorDialState {
  return state === 'monday' ? 'saturday' : 'monday';
}

/** Parse the persisted reduce-flash flag. Only the explicit '1' opts in. */
export function parseReduceFlash(value: unknown): boolean {
  return value === '1';
}

/** Read the dial state from storage, guarding every failure mode (SSR, privacy mode, corrupt JSON). */
export function readStoredDialState(storage: Pick<Storage, 'getItem'> | null | undefined): DelayVectorDialState {
  if (!storage) return DV_DIAL_DEFAULT;
  try {
    return normaliseDialState(storage.getItem(DV_DIAL_STORAGE_KEY));
  } catch {
    return DV_DIAL_DEFAULT;
  }
}

export function readStoredReduceFlash(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
  if (!storage) return false;
  try {
    return parseReduceFlash(storage.getItem(DV_FLASH_STORAGE_KEY));
  } catch {
    return false;
  }
}

/** Persist helpers — write failures (private mode etc.) are swallowed; state still applies in-memory. */
export function writeStoredDialState(storage: Pick<Storage, 'setItem'> | null | undefined, state: DelayVectorDialState): void {
  try {
    storage?.setItem(DV_DIAL_STORAGE_KEY, state);
  } catch {
    /* non-fatal */
  }
}

export function writeStoredReduceFlash(storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined, reduced: boolean): void {
  try {
    if (reduced) storage?.setItem(DV_FLASH_STORAGE_KEY, '1');
    else storage?.removeItem(DV_FLASH_STORAGE_KEY);
  } catch {
    /* non-fatal */
  }
}

/** True when the first-visit signal lock has already played (or was skipped). */
export function readSignalLockSeen(storage: Pick<Storage, 'getItem'> | null | undefined): boolean {
  if (!storage) return true; // no storage → never trap the user behind an overlay
  try {
    return storage.getItem(DV_SIGNAL_LOCK_KEY) === '1';
  } catch {
    return true;
  }
}

export function writeSignalLockSeen(storage: Pick<Storage, 'setItem'> | null | undefined): void {
  try {
    storage?.setItem(DV_SIGNAL_LOCK_KEY, '1');
  } catch {
    /* non-fatal */
  }
}

/**
 * Pre-paint bootstrap script (stringified into app/layout.tsx for delayvector
 * only). Reads persisted state and stamps the data attributes before first
 * paint so the dial never flashes the wrong state. Kept as a function so the
 * exact script text is unit-testable.
 */
export function dvPrePaintScript(): string {
  return `(function(){try{var d=document.documentElement;d.dataset.${DV_DIAL_ATTR}=localStorage.getItem('${DV_DIAL_STORAGE_KEY}')==='saturday'?'saturday':'monday';if(localStorage.getItem('${DV_FLASH_STORAGE_KEY}')==='1')d.dataset.${DV_FLASH_ATTR}='${DV_FLASH_REDUCED}';}catch(e){document.documentElement.dataset.${DV_DIAL_ATTR}='monday';}})()`;
}
