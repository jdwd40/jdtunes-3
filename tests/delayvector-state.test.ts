import { describe, expect, it } from 'vitest';
import {
  DV_DIAL_ATTR,
  DV_DIAL_DEFAULT,
  DV_DIAL_STORAGE_KEY,
  DV_FLASH_ATTR,
  DV_FLASH_STORAGE_KEY,
  DV_SIGNAL_LOCK_KEY,
  dvPrePaintScript,
  flipDialState,
  normaliseDialState,
  parseDialState,
  parseReduceFlash,
  readSignalLockSeen,
  readStoredDialState,
  readStoredReduceFlash,
  writeSignalLockSeen,
  writeStoredDialState,
  writeStoredReduceFlash,
} from '@/lib/delayvector-state';

/** Minimal in-memory Storage stub (getItem/setItem/removeItem). */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

describe('dial state parsing', () => {
  it('accepts exactly the two states of the night', () => {
    expect(parseDialState('monday')).toBe('monday');
    expect(parseDialState('saturday')).toBe('saturday');
    expect(parseDialState('friday')).toBeNull();
    expect(parseDialState('')).toBeNull();
    expect(parseDialState(null)).toBeNull();
    expect(parseDialState(undefined)).toBeNull();
  });

  it('normalises unknown values to the Monday default', () => {
    expect(DV_DIAL_DEFAULT).toBe('monday');
    expect(normaliseDialState('garbage')).toBe('monday');
    expect(normaliseDialState('saturday')).toBe('saturday');
  });

  it('flips between states', () => {
    expect(flipDialState('monday')).toBe('saturday');
    expect(flipDialState('saturday')).toBe('monday');
  });
});

describe('reduce-flash parsing', () => {
  it('only the explicit 1 opts in', () => {
    expect(parseReduceFlash('1')).toBe(true);
    expect(parseReduceFlash('0')).toBe(false);
    expect(parseReduceFlash('true')).toBe(false);
    expect(parseReduceFlash(null)).toBe(false);
  });
});

describe('storage round-trips', () => {
  it('reads and writes the dial state under the freqdom:* key', () => {
    const storage = fakeStorage();
    expect(readStoredDialState(storage)).toBe('monday');
    writeStoredDialState(storage, 'saturday');
    expect(storage.map.get(DV_DIAL_STORAGE_KEY)).toBe('saturday');
    expect(readStoredDialState(storage)).toBe('saturday');
  });

  it('treats a corrupt stored dial value as Monday', () => {
    const storage = fakeStorage({ [DV_DIAL_STORAGE_KEY]: '{"weird":true}' });
    expect(readStoredDialState(storage)).toBe('monday');
  });

  it('reads and clears the reduce-flash flag', () => {
    const storage = fakeStorage();
    expect(readStoredReduceFlash(storage)).toBe(false);
    writeStoredReduceFlash(storage, true);
    expect(storage.map.get(DV_FLASH_STORAGE_KEY)).toBe('1');
    expect(readStoredReduceFlash(storage)).toBe(true);
    writeStoredReduceFlash(storage, false);
    expect(storage.map.has(DV_FLASH_STORAGE_KEY)).toBe(false);
    expect(readStoredReduceFlash(storage)).toBe(false);
  });

  it('never traps a storage-less client behind the signal lock', () => {
    expect(readSignalLockSeen(null)).toBe(true);
    expect(readSignalLockSeen(undefined)).toBe(true);
    const storage = fakeStorage();
    expect(readSignalLockSeen(storage)).toBe(false);
    writeSignalLockSeen(storage);
    expect(storage.map.get(DV_SIGNAL_LOCK_KEY)).toBe('1');
    expect(readSignalLockSeen(storage)).toBe(true);
  });

  it('survives throwing storage (privacy modes)', () => {
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(readStoredDialState(throwing)).toBe('monday');
    expect(readStoredReduceFlash(throwing)).toBe(false);
    expect(readSignalLockSeen(throwing)).toBe(true);
  });
});

describe('pre-paint script', () => {
  it('restores both data attributes from the shared storage keys', () => {
    const script = dvPrePaintScript();
    expect(script).toContain(DV_DIAL_STORAGE_KEY);
    expect(script).toContain(DV_FLASH_STORAGE_KEY);
    expect(script).toContain(`dataset.${DV_DIAL_ATTR}`);
    expect(script).toContain(`dataset.${DV_FLASH_ATTR}`);
    expect(script).toContain("'saturday'");
    // Fail-safe: even the catch branch must stamp a valid state.
    expect(script).toContain("'monday'");
  });
});
