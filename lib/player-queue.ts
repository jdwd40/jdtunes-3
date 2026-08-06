// Pure queue + persistence logic for the Freqdom Player.
// Kept free of React/DOM so it can be unit tested directly.
import type { QueueTrack } from './catalogue';

export type RepeatMode = 'off' | 'all' | 'one';

export interface PersistedState {
  queue: QueueTrack[];
  index: number;
  position: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

/** Client storage keys (branded `freqdom:*`; `jdtunes:*` kept only for one-time migration). */
export const STORAGE_KEY = 'freqdom:player';
export const HISTORY_KEY = 'freqdom:history';
export const LEGACY_STORAGE_KEY = 'jdtunes:player';
export const LEGACY_HISTORY_KEY = 'jdtunes:history';

/** Window events coordinating the audio element with YouTube embeds. */
export const YT_PLAY_EVENT = 'freqdom:yt-play';
export const AUDIO_PLAY_EVENT = 'freqdom:audio-play';

export const DEFAULT_VOLUME = 0.9;
export const MAX_HISTORY = 50;

/** Minimal slice of `Storage` used here — lets tests pass a plain stub. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function clampIndex(index: number, length: number): number {
  if (length <= 0) return -1;
  return Math.min(Math.max(index, 0), length - 1);
}

export function serialisePersisted(state: PersistedState): string {
  return JSON.stringify({
    queue: state.queue,
    index: state.index,
    position: state.position,
    volume: state.volume,
    shuffle: state.shuffle,
    repeat: state.repeat,
  } satisfies PersistedState);
}

/** Parse + normalise persisted player state; returns null for anything unusable. */
export function parsePersisted(raw: string | null): PersistedState | null {
  if (!raw) return null;
  let parsed: Partial<PersistedState> | null;
  try {
    parsed = JSON.parse(raw) as Partial<PersistedState>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.queue)) return null;

  const queue = parsed.queue.filter((t): t is QueueTrack => !!t && typeof t.id === 'string' && typeof t.streamUrl === 'string');
  const volume = typeof parsed.volume === 'number' && isFinite(parsed.volume) ? Math.min(1, Math.max(0, parsed.volume)) : DEFAULT_VOLUME;
  const position = typeof parsed.position === 'number' && isFinite(parsed.position) && parsed.position > 0 ? parsed.position : 0;
  return {
    queue,
    index: clampIndex(typeof parsed.index === 'number' ? parsed.index : -1, queue.length),
    position,
    volume,
    shuffle: !!parsed.shuffle,
    repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
  };
}

/**
 * Read persisted state, migrating from the legacy `jdtunes:*` key once if the
 * branded key is missing. The migrated value is written back under the new key.
 */
export function readPersisted(store: KeyValueStore): PersistedState | null {
  const current = parsePersisted(store.getItem(STORAGE_KEY));
  if (current) return current;
  const legacy = parsePersisted(store.getItem(LEGACY_STORAGE_KEY));
  if (!legacy) return null;
  try {
    store.setItem(STORAGE_KEY, serialisePersisted(legacy));
  } catch {
    // storage full/blocked — non-fatal, state is still returned
  }
  return legacy;
}

export interface NextIndexInput {
  index: number;
  length: number;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Injectable for deterministic tests. */
  random?: () => number;
}

/** Index to play after the current one, or null when playback should stop. */
export function nextIndex({ index, length, shuffle, repeat, random = Math.random }: NextIndexInput): number | null {
  if (length <= 0) return null;
  if (shuffle && length > 1) {
    let r = index;
    // Any track but the current one.
    for (let attempts = 0; r === index && attempts < 20; attempts++) r = Math.floor(random() * length);
    if (r === index) r = (index + 1) % length;
    return r;
  }
  if (index < length - 1) return index + 1;
  if (repeat === 'all') return 0;
  return null;
}

/** Index to play when skipping back, or null when already at the start. */
export function prevIndex(index: number, length: number): number | null {
  if (length <= 0 || index <= 0) return null;
  return Math.min(index, length) - 1;
}

/**
 * Queue state for playing a list from a given position: the list *replaces* the
 * queue so playback continues through the remaining tracks in order.
 */
export function queueFromList(tracks: QueueTrack[], startIndex: number): { queue: QueueTrack[]; index: number } | null {
  if (!tracks || tracks.length === 0) return null;
  return { queue: tracks, index: clampIndex(startIndex, tracks.length) };
}

/** Queue state after inserting a lone track next to the current one (no list context). */
export function queueWithTrack(
  queue: QueueTrack[],
  index: number,
  track: QueueTrack,
): { queue: QueueTrack[]; index: number } {
  const existing = queue.findIndex((t) => t.id === track.id);
  if (existing >= 0) return { queue, index: existing };
  const insertAt = index >= 0 ? index + 1 : queue.length;
  return { queue: [...queue.slice(0, insertAt), track, ...queue.slice(insertAt)], index: insertAt };
}

/** Queue state after removing the item at `removeAt`. */
export function queueWithoutIndex(queue: QueueTrack[], index: number, removeAt: number): { queue: QueueTrack[]; index: number } {
  if (removeAt < 0 || removeAt >= queue.length) return { queue, index };
  const nq = queue.filter((_, i) => i !== removeAt);
  let nextIdx = index;
  if (removeAt < index) nextIdx = index - 1;
  else if (removeAt === index) nextIdx = clampIndex(index, nq.length);
  return { queue: nq, index: clampIndex(nextIdx, nq.length) };
}

/** Queue state after moving an item, keeping the playing track selected. */
export function queueWithMove(queue: QueueTrack[], index: number, from: number, to: number): { queue: QueueTrack[]; index: number } {
  if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return { queue, index };
  const nq = [...queue];
  const [item] = nq.splice(from, 1);
  nq.splice(to, 0, item);
  let nextIdx = index;
  if (index === from) nextIdx = to;
  else if (from < index && to >= index) nextIdx = index - 1;
  else if (from > index && to <= index) nextIdx = index + 1;
  return { queue: nq, index: nextIdx };
}
