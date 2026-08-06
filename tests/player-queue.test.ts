import { describe, it, expect } from 'vitest';
import {
  DEFAULT_VOLUME,
  HISTORY_KEY,
  LEGACY_HISTORY_KEY,
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  AUDIO_PLAY_EVENT,
  YT_PLAY_EVENT,
  clampIndex,
  nextIndex,
  parsePersisted,
  prevIndex,
  queueFromList,
  queueWithMove,
  queueWithTrack,
  queueWithoutIndex,
  readPersisted,
  serialisePersisted,
  type KeyValueStore,
  type PersistedState,
} from '@/lib/player-queue';
import type { QueueTrack } from '@/lib/catalogue';

function track(id: string): QueueTrack {
  return {
    id,
    title: `Track ${id}`,
    artists: [{ name: 'Artist', slug: 'artist' }],
    imageUrl: null,
    streamUrl: `/api/tracks/${id}/stream`,
    durationSeconds: 100,
  };
}

const album = [track('a'), track('b'), track('c')];

/** In-memory `Storage` slice for persistence tests. */
function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('storage keys', () => {
  it('are branded freqdom, with jdtunes kept only for migration', () => {
    expect(STORAGE_KEY).toBe('freqdom:player');
    expect(HISTORY_KEY).toBe('freqdom:history');
    expect(YT_PLAY_EVENT).toBe('freqdom:yt-play');
    expect(AUDIO_PLAY_EVENT).toBe('freqdom:audio-play');
    expect(LEGACY_STORAGE_KEY).toBe('jdtunes:player');
    expect(LEGACY_HISTORY_KEY).toBe('jdtunes:history');
  });
});

describe('clampIndex', () => {
  it('keeps the index inside the queue', () => {
    expect(clampIndex(5, 3)).toBe(2);
    expect(clampIndex(-4, 3)).toBe(0);
    expect(clampIndex(1, 3)).toBe(1);
  });

  it('returns -1 for an empty queue', () => {
    expect(clampIndex(0, 0)).toBe(-1);
  });
});

describe('nextIndex', () => {
  it('advances in order', () => {
    expect(nextIndex({ index: 0, length: 3, shuffle: false, repeat: 'off' })).toBe(1);
    expect(nextIndex({ index: 1, length: 3, shuffle: false, repeat: 'off' })).toBe(2);
  });

  it('stops at the end of the queue with repeat off', () => {
    expect(nextIndex({ index: 2, length: 3, shuffle: false, repeat: 'off' })).toBeNull();
  });

  it('wraps to the start with repeat all', () => {
    expect(nextIndex({ index: 2, length: 3, shuffle: false, repeat: 'all' })).toBe(0);
  });

  it('picks another track when shuffling', () => {
    // Deterministic random that would otherwise re-pick the current track.
    expect(nextIndex({ index: 1, length: 3, shuffle: true, repeat: 'off', random: () => 0.5 })).toBe(2);
    expect(nextIndex({ index: 1, length: 3, shuffle: true, repeat: 'off', random: () => 0 })).toBe(0);
  });

  it('never returns the current track when shuffling', () => {
    // random() always resolves to the current index — the fallback must kick in.
    expect(nextIndex({ index: 1, length: 3, shuffle: true, repeat: 'off', random: () => 0.4 })).toBe(2);
  });

  it('returns null for an empty queue', () => {
    expect(nextIndex({ index: -1, length: 0, shuffle: false, repeat: 'all' })).toBeNull();
  });
});

describe('prevIndex', () => {
  it('steps back', () => {
    expect(prevIndex(2, 3)).toBe(1);
  });

  it('returns null at the start', () => {
    expect(prevIndex(0, 3)).toBeNull();
    expect(prevIndex(0, 0)).toBeNull();
  });
});

describe('queueFromList', () => {
  it('replaces the queue and starts at the chosen index', () => {
    expect(queueFromList(album, 1)).toEqual({ queue: album, index: 1 });
  });

  it('keeps the remaining tracks after the start index so playback continues', () => {
    const state = queueFromList(album, 1)!;
    expect(state.queue.slice(state.index + 1).map((t) => t.id)).toEqual(['c']);
  });

  it('clamps an out-of-range start index', () => {
    expect(queueFromList(album, 99)).toEqual({ queue: album, index: 2 });
    expect(queueFromList(album, -1)).toEqual({ queue: album, index: 0 });
  });

  it('returns null for an empty album', () => {
    expect(queueFromList([], 0)).toBeNull();
  });
});

describe('queueWithTrack', () => {
  it('inserts a lone track after the current one', () => {
    const { queue, index } = queueWithTrack(album, 0, track('d'));
    expect(queue.map((t) => t.id)).toEqual(['a', 'd', 'b', 'c']);
    expect(index).toBe(1);
  });

  it('jumps to the track when it is already queued', () => {
    expect(queueWithTrack(album, 0, track('c'))).toEqual({ queue: album, index: 2 });
  });

  it('appends when nothing is playing', () => {
    const { queue, index } = queueWithTrack([], -1, track('a'));
    expect(queue.map((t) => t.id)).toEqual(['a']);
    expect(index).toBe(0);
  });
});

describe('queueWithoutIndex', () => {
  it('shifts the index when removing before the current track', () => {
    expect(queueWithoutIndex(album, 2, 0)).toEqual({ queue: [album[1], album[2]], index: 1 });
  });

  it('keeps the index when removing after the current track', () => {
    expect(queueWithoutIndex(album, 0, 2)).toEqual({ queue: [album[0], album[1]], index: 0 });
  });

  it('clamps when removing the last track of the queue', () => {
    expect(queueWithoutIndex(album, 2, 2)).toEqual({ queue: [album[0], album[1]], index: 1 });
  });

  it('ignores an out-of-range removal', () => {
    expect(queueWithoutIndex(album, 1, 9)).toEqual({ queue: album, index: 1 });
  });
});

describe('queueWithMove', () => {
  it('follows the playing track when it is moved', () => {
    const { queue, index } = queueWithMove(album, 0, 0, 2);
    expect(queue.map((t) => t.id)).toEqual(['b', 'c', 'a']);
    expect(index).toBe(2);
  });

  it('keeps the playing track selected when other items move around it', () => {
    const { queue, index } = queueWithMove(album, 1, 0, 2);
    expect(queue.map((t) => t.id)).toEqual(['b', 'c', 'a']);
    expect(queue[index].id).toBe('b');
  });

  it('keeps the playing track selected when an item moves in front of it', () => {
    const { queue, index } = queueWithMove(album, 1, 2, 0);
    expect(queue.map((t) => t.id)).toEqual(['c', 'a', 'b']);
    expect(queue[index].id).toBe('b');
  });

  it('ignores no-op and out-of-range moves', () => {
    expect(queueWithMove(album, 1, 1, 1)).toEqual({ queue: album, index: 1 });
    expect(queueWithMove(album, 1, 0, 9)).toEqual({ queue: album, index: 1 });
  });
});

describe('persisted state', () => {
  const state: PersistedState = {
    queue: album,
    index: 1,
    position: 42.5,
    volume: 0.5,
    shuffle: true,
    repeat: 'all',
  };

  it('round-trips through serialise/parse (navigation persistence)', () => {
    expect(parsePersisted(serialisePersisted(state))).toEqual(state);
  });

  it('rejects unusable payloads', () => {
    expect(parsePersisted(null)).toBeNull();
    expect(parsePersisted('not json')).toBeNull();
    expect(parsePersisted('{"queue":"nope"}')).toBeNull();
  });

  it('drops malformed tracks and normalises out-of-range values', () => {
    const parsed = parsePersisted(
      JSON.stringify({ queue: [album[0], { id: 5 }, null], index: 7, position: -3, volume: 4, repeat: 'nonsense' }),
    );
    expect(parsed).toEqual({
      queue: [album[0]],
      index: 0,
      position: 0,
      volume: 1, // clamped into range
      shuffle: false,
      repeat: 'off',
    });
  });

  it('falls back to the default volume when it is missing or not a number', () => {
    expect(parsePersisted(JSON.stringify({ queue: album }))?.volume).toBe(DEFAULT_VOLUME);
    expect(parsePersisted(JSON.stringify({ queue: album, volume: 'loud' }))?.volume).toBe(DEFAULT_VOLUME);
  });

  it('reports an empty queue as index -1', () => {
    expect(parsePersisted(JSON.stringify({ queue: [], index: 3 }))?.index).toBe(-1);
  });
});

describe('readPersisted', () => {
  it('reads the freqdom key', () => {
    const store = memoryStore({
      [STORAGE_KEY]: serialisePersisted({ queue: album, index: 2, position: 0, volume: 0.3, shuffle: false, repeat: 'off' }),
    });
    expect(readPersisted(store)?.index).toBe(2);
  });

  it('migrates the legacy jdtunes key once and writes it back', () => {
    const legacy = serialisePersisted({ queue: album, index: 1, position: 10, volume: 0.4, shuffle: false, repeat: 'one' });
    const store = memoryStore({ [LEGACY_STORAGE_KEY]: legacy });

    const migrated = readPersisted(store);
    expect(migrated?.index).toBe(1);
    expect(migrated?.repeat).toBe('one');
    expect(parsePersisted(store.data[STORAGE_KEY])?.index).toBe(1);
  });

  it('prefers the freqdom key over the legacy one', () => {
    const store = memoryStore({
      [STORAGE_KEY]: serialisePersisted({ queue: album, index: 2, position: 0, volume: 0.9, shuffle: false, repeat: 'off' }),
      [LEGACY_STORAGE_KEY]: serialisePersisted({ queue: album, index: 0, position: 0, volume: 0.9, shuffle: false, repeat: 'off' }),
    });
    expect(readPersisted(store)?.index).toBe(2);
  });

  it('returns null when nothing is stored', () => {
    expect(readPersisted(memoryStore())).toBeNull();
  });
});
