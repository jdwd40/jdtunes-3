// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider';
import { TrackDetailsSync } from '@/components/TrackDetailsSync';
import type { QueueTrack } from '@/lib/catalogue';

/**
 * Issue #12: when playback advances (autoplay or manual Next/Previous) while
 * the user is on a Song Details page, the page must follow to the newly
 * playing track — without interrupting playback, without redirecting a user
 * who deliberately opened another track's details, and without loops.
 */

const replaceMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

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

let player!: Player;

function Probe() {
  const value = usePlayer();
  useEffect(() => {
    player = value;
  });
  return (
    <div>
      <span data-testid="current">{value.current?.id ?? 'none'}</span>
      <span data-testid="playing">{String(value.playing)}</span>
    </div>
  );
}

function state() {
  const read = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.textContent ?? '';
  return { current: read('current'), playing: read('playing') === 'true' };
}

function renderDetails(trackId: string) {
  const utils = render(
    <PlayerProvider>
      <TrackDetailsSync trackId={trackId} />
      <Probe />
    </PlayerProvider>,
  );
  const audio = document.querySelector('audio');
  if (!audio) throw new Error('player did not mount an audio element');
  const rerenderDetails = (nextTrackId: string) =>
    utils.rerender(
      <PlayerProvider>
        <TrackDetailsSync trackId={nextTrackId} />
        <Probe />
      </PlayerProvider>,
    );
  return { ...utils, audio, rerenderDetails };
}

beforeEach(() => {
  installAudioStub();
  localStorage.clear();
  replaceMock.mockClear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TrackDetailsSync', () => {
  it('follows the track when autoplay advances on ended', () => {
    const { audio } = renderDetails('a1');
    act(() => player.playAll(album, 0));
    expect(state().current).toBe('a1');
    expect(replaceMock).not.toHaveBeenCalled();

    act(() => {
      fireEvent.ended(audio);
    });

    expect(state()).toEqual({ current: 'a2', playing: true });
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('/track/a2');
  });

  it('does not interrupt playback while following the track', () => {
    const { audio } = renderDetails('a1');
    act(() => player.playAll(album, 0));
    act(() => {
      fireEvent.ended(audio);
    });
    // Playback of the next track continued; the sync never touches the element.
    expect(state().playing).toBe(true);
    expect((audio as HTMLAudioElement & { _paused?: boolean })._paused).toBe(false);
  });

  it('follows manual Next', () => {
    renderDetails('a1');
    act(() => player.playAll(album, 0));
    act(() => player.next());

    expect(state().current).toBe('a2');
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('/track/a2');
  });

  it('follows manual Previous', () => {
    renderDetails('a2');
    act(() => player.playAll(album, 1));
    expect(state().current).toBe('a2');

    act(() => player.prev());

    expect(state().current).toBe('a1');
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith('/track/a1');
  });

  it('does not redirect when the page track was never the playing one', () => {
    // User opened b1's details while album a* is playing; autoplay advancing
    // must not yank them to the playing track.
    const { audio } = renderDetails('b1');
    act(() => player.playAll(album, 0));
    act(() => {
      fireEvent.ended(audio);
    });

    expect(state().current).toBe('a2');
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('does not redirect when playback stops at the end of the queue', () => {
    const { audio } = renderDetails('a3');
    act(() => player.playAll(album, 2));
    act(() => {
      fireEvent.ended(audio);
    });

    expect(state()).toEqual({ current: 'a3', playing: false });
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('does not redirect when the queue is cleared', () => {
    renderDetails('a1');
    act(() => player.playAll(album, 0));
    act(() => player.clearQueue());

    expect(state().current).toBe('none');
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('does not redirect when repeat-one replays the same track', () => {
    const { audio } = renderDetails('a1');
    act(() => player.playAll(album, 0));
    act(() => player.cycleRepeat()); // off -> all
    act(() => player.cycleRepeat()); // all -> one
    act(() => {
      fireEvent.ended(audio);
    });

    expect(state()).toEqual({ current: 'a1', playing: true });
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('redirects once per advance and keeps following after navigation lands', () => {
    const { audio, rerenderDetails } = renderDetails('a1');
    act(() => player.playAll(album, 0));
    act(() => {
      fireEvent.ended(audio);
    });
    expect(replaceMock).toHaveBeenCalledTimes(1);

    // Navigation completes: the page now shows a2 (the track the player is on).
    rerenderDetails('a2');
    expect(replaceMock).toHaveBeenCalledTimes(1);

    // The next autoplay advance is followed from the new page.
    act(() => {
      fireEvent.ended(audio);
    });
    expect(state().current).toBe('a3');
    expect(replaceMock).toHaveBeenCalledTimes(2);
    expect(replaceMock).toHaveBeenLastCalledWith('/track/a3');
  });

  it('re-anchors without redirecting when the user navigates to another track page', () => {
    // On a1's details (a1 playing), the user clicks through to a3's details.
    const { rerenderDetails } = renderDetails('a1');
    act(() => player.playAll(album, 0));
    rerenderDetails('a3');
    expect(replaceMock).not.toHaveBeenCalled();

    // a3 was never the playing track on this page, so manual Next stays put.
    act(() => player.next());
    expect(state().current).toBe('a2');
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
