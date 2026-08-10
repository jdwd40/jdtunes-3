// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider';
import { LEGACY_STORAGE_KEY, STORAGE_KEY, parsePersisted, serialisePersisted } from '@/lib/player-queue';
import type { QueueTrack } from '@/lib/catalogue';

type Player = ReturnType<typeof usePlayer>;

function makeTrack(id: string): QueueTrack {
  return {
    id,
    title: `Track ${id}`,
    artists: [{ name: 'Artist', slug: 'artist' }],
    imageUrl: null,
    streamUrl: `/api/tracks/${id}/stream`,
    durationSeconds: 100,
  };
}

const album = [makeTrack('a1'), makeTrack('a2'), makeTrack('a3')];
const otherAlbum = [makeTrack('b1'), makeTrack('b2')];

/**
 * jsdom implements no media playback, so `play`/`pause`/`load` are stubbed with
 * just enough behaviour (a `paused` flag plus play/pause events) for the
 * provider's effects and event handlers to run as they do in a browser.
 */
function installAudioStub() {
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'paused', {
    configurable: true,
    get(this: { _paused?: boolean }) {
      return this._paused ?? true;
    },
  });
  Object.defineProperty(proto, 'currentTime', {
    configurable: true,
    get(this: { _time?: number }) {
      return this._time ?? 0;
    },
    set(this: { _time?: number }, v: number) {
      this._time = v;
    },
  });
  proto.load = function load() {};
  proto.play = function play(this: HTMLMediaElement & { _paused?: boolean }) {
    this._paused = false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  proto.pause = function pause(this: HTMLMediaElement & { _paused?: boolean }) {
    this._paused = true;
    this.dispatchEvent(new Event('pause'));
  };
}

/** Assigned by <Probe /> on every render so tests can drive the context directly. */
let player!: Player;

function Probe() {
  const value = usePlayer();
  // Published after render (not during) so the context stays a pure read here.
  useEffect(() => {
    player = value;
  });
  return (
    <div>
      <span data-testid="current">{value.current?.id ?? 'none'}</span>
      <span data-testid="queue">{value.queue.map((t) => t.id).join(',')}</span>
      <span data-testid="index">{value.index}</span>
      <span data-testid="playing">{String(value.playing)}</span>
    </div>
  );
}

function renderPlayer() {
  const utils = render(
    <PlayerProvider>
      <Probe />
    </PlayerProvider>,
  );
  const audio = document.querySelector('audio');
  if (!audio) throw new Error('player did not mount an audio element');
  return { ...utils, audio };
}

function state() {
  const read = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
  return {
    current: read('current'),
    queue: read('queue'),
    index: Number(read('index')),
    playing: read('playing') === 'true',
  };
}

beforeEach(() => {
  installAudioStub();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('playAll', () => {
  it('replaces the queue with the album and starts at the first track', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));

    expect(state()).toMatchObject({ current: 'a1', queue: 'a1,a2,a3', index: 0, playing: true });
  });

  it('replaces an existing queue rather than appending to it', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));
    act(() => player.playAll(otherAlbum, 0));

    expect(state()).toMatchObject({ current: 'b1', queue: 'b1,b2', index: 0 });
  });

  it('ignores an empty album', () => {
    renderPlayer();
    act(() => player.playAll([], 0));

    expect(state()).toMatchObject({ current: 'none', queue: '', index: -1, playing: false });
  });
});

describe('playing an individual track from a list', () => {
  it('queues the whole list and starts at the selected index', () => {
    renderPlayer();
    act(() => player.playFromList(album, 1));

    expect(state()).toMatchObject({ current: 'a2', queue: 'a1,a2,a3', index: 1, playing: true });
  });

  it('continues through the remaining tracks in order', () => {
    const { audio } = renderPlayer();
    act(() => player.playFromList(album, 1));

    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a3', index: 2 });

    // Only one track remained after a3, so playback stops rather than wrapping.
    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a3', index: 2, playing: false });
  });

  it('replaces a previous album queue', () => {
    renderPlayer();
    act(() => player.playAll(otherAlbum, 0));
    act(() => player.playFromList(album, 2));

    expect(state()).toMatchObject({ current: 'a3', queue: 'a1,a2,a3', index: 2 });
  });
});

describe('playing a lone track outside a list', () => {
  it('inserts it after the current track and keeps the rest of the queue', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));
    act(() => player.playTrack(makeTrack('single')));

    expect(state()).toMatchObject({ current: 'single', queue: 'a1,single,a2,a3', index: 1 });
  });

  it('starts a queue of its own when nothing is playing', () => {
    renderPlayer();
    act(() => player.playTrack(makeTrack('single')));

    expect(state()).toMatchObject({ current: 'single', queue: 'single', index: 0, playing: true });
  });
});

describe('ended', () => {
  it('advances to the next track automatically', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 0));

    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a2', index: 1, playing: true });

    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a3', index: 2, playing: true });
  });

  it('wraps to the start with repeat all', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 2));
    act(() => player.cycleRepeat()); // off -> all

    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a1', index: 0 });
  });

  it('replays the same track with repeat one', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 0));
    act(() => player.cycleRepeat()); // off -> all
    act(() => player.cycleRepeat()); // all -> one

    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a1', index: 0 });
  });

  it('keeps playing the next track when the browser fires pause before ended', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 0));

    // Per the HTML media spec a finished track fires `pause` with `ended`
    // already true right before `ended`; that pause is not a user pause.
    Object.defineProperty(audio, 'ended', { configurable: true, get: () => true });
    act(() => {
      audio.pause(); // element-level pause, as the browser does at track end
      fireEvent.ended(audio);
    });

    expect(state()).toMatchObject({ current: 'a2', index: 1, playing: true });
  });

  it('ignores duplicate ended events for the same track end', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 0));

    // Two `ended` dispatches for one track end must advance exactly one track.
    act(() => {
      fireEvent.ended(audio);
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a2', index: 1, playing: true });

    // A genuinely new track end (next src loaded) still advances normally.
    act(() => {
      fireEvent.ended(audio);
    });
    expect(state()).toMatchObject({ current: 'a3', index: 2, playing: true });
  });
});

describe('transport controls', () => {
  it('skips forward and back through the queue', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));

    act(() => player.next());
    expect(state()).toMatchObject({ current: 'a2', index: 1 });

    act(() => player.prev());
    expect(state()).toMatchObject({ current: 'a1', index: 0 });
  });

  it('jumps straight to a queued track', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));
    act(() => player.jumpTo(2));

    expect(state()).toMatchObject({ current: 'a3', index: 2 });
  });

  it('pauses and resumes', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));
    expect(state().playing).toBe(true);

    act(() => player.togglePlay());
    expect(state().playing).toBe(false);

    act(() => player.togglePlay());
    expect(state().playing).toBe(true);
  });
});

describe('graceful failures', () => {
  it('advances past a track whose audio will not load', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 0));

    act(() => {
      fireEvent.error(audio);
    });
    expect(state()).toMatchObject({ current: 'a2', index: 1 });
  });

  it('stops instead of looping when every track fails', () => {
    const { audio } = renderPlayer();
    act(() => player.playAll(album, 0));

    for (let i = 0; i < album.length + 2; i++) {
      act(() => {
        fireEvent.error(audio);
      });
    }
    expect(state().playing).toBe(false);
  });

  it('clears an empty queue without a current track', () => {
    renderPlayer();
    act(() => player.playAll(album, 0));
    act(() => player.clearQueue());

    expect(state()).toMatchObject({ current: 'none', queue: '', index: -1, playing: false });
  });
});

describe('persistence across navigation', () => {
  it('writes the queue under the freqdom key', () => {
    const { unmount } = renderPlayer();
    act(() => player.playFromList(album, 1));
    act(() => player.setVolume(0.4));
    unmount();

    const persisted = parsePersisted(localStorage.getItem(STORAGE_KEY));
    expect(persisted?.queue.map((t) => t.id)).toEqual(['a1', 'a2', 'a3']);
    expect(persisted?.index).toBe(1);
    expect(persisted?.volume).toBeCloseTo(0.4);
  });

  it('restores the queue on the next mount', () => {
    const { unmount } = renderPlayer();
    act(() => player.playFromList(album, 2));
    unmount();
    cleanup();

    renderPlayer();
    expect(state()).toMatchObject({ current: 'a3', queue: 'a1,a2,a3', index: 2, playing: false });
  });

  it('migrates a legacy jdtunes queue on first load', () => {
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      serialisePersisted({ queue: album, index: 1, position: 0, volume: 0.7, shuffle: false, repeat: 'off' }),
    );

    renderPlayer();
    expect(state()).toMatchObject({ current: 'a2', queue: 'a1,a2,a3', index: 1 });
    expect(parsePersisted(localStorage.getItem(STORAGE_KEY))?.index).toBe(1);
  });
});
