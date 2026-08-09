// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { DelayVectorBlock } from '@/components/DelayVectorBlock';
import { DelayVectorDial } from '@/components/DelayVectorDial';
import { DelayVectorSignalLock } from '@/components/DelayVectorSignalLock';
import {
  DV_DIAL_STORAGE_KEY,
  DV_FLASH_STORAGE_KEY,
  DV_SIGNAL_LOCK_KEY,
} from '@/lib/delayvector-state';
import type { QueueTrack } from '@/lib/catalogue';

function makeTrack(id: string, title: string): QueueTrack {
  return {
    id,
    title,
    artists: [{ name: 'Delay Vector', slug: 'delay-vector' }],
    imageUrl: null,
    streamUrl: `/api/tracks/${id}/stream`,
    durationSeconds: 137,
  };
}

const tracks = [makeTrack('t1', 'Stairwell'), makeTrack('t2', 'Key Meter'), makeTrack('t3', 'Last Bus')];

/** Same minimal media stub the provider tests use — jsdom cannot play audio. */
function installAudioStub() {
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'paused', {
    configurable: true,
    get(this: { _paused?: boolean }) {
      return this._paused ?? true;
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

beforeEach(() => {
  installAudioStub();
  // jsdom has no matchMedia; default to full-motion for these tests.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.localStorage.clear();
  delete document.documentElement.dataset.dvState;
  delete document.documentElement.dataset.dvFlash;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DelayVectorBlock', () => {
  it('lights one real button per track and keeps dark windows out of the tab order', () => {
    const { getByRole, getAllByRole, container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={tracks} />
      </PlayerProvider>,
    );
    const buttons = getAllByRole('button');
    expect(buttons).toHaveLength(3);
    expect(getByRole('button', { name: /Play Stairwell \(DV—001\)/ })).toBeTruthy();
    // 12 windows total → 9 dark fillers, all presentational.
    expect(container.querySelectorAll('.dv-window-dark[aria-hidden="true"]')).toHaveLength(9);
  });

  it('pressing a lit window queues the whole signal log from that track', () => {
    const { getByRole, container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={tracks} />
      </PlayerProvider>,
    );
    fireEvent.click(getByRole('button', { name: /Play Key Meter \(DV—002\)/ }));
    // The current window now carries the live green lamp.
    expect(container.querySelector('.dv-window-lamp-live')).toBeTruthy();
    expect(getByRole('button', { name: /Pause Key Meter \(DV—002\)/ })).toBeTruthy();
  });

  it('shows the mono catalogue line on the balcony rail when a window is focused', () => {
    const { getByRole, getByText } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={tracks} />
      </PlayerProvider>,
    );
    fireEvent.focus(getByRole('button', { name: /Play Last Bus \(DV—003\)/ }));
    expect(getByText(/DV—003 · LAST BUS · 2:17/)).toBeTruthy();
  });

  it('renders nothing when the catalogue is empty', () => {
    const { container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={[]} />
      </PlayerProvider>,
    );
    // PlayerProvider renders its <audio> element, so assert on the block itself.
    expect(container.querySelector('.dv-block')).toBeNull();
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('DelayVectorDial', () => {
  it('defaults to Monday and flips the html state + storage on toggle', async () => {
    const { getByRole } = render(<DelayVectorDial />);
    const dial = getByRole('button', { name: /The dial/i });
    expect(dial.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(dial);
    expect(document.documentElement.dataset.dvState).toBe('saturday');
    expect(window.localStorage.getItem(DV_DIAL_STORAGE_KEY)).toBe('saturday');
    expect(dial.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(dial);
    expect(document.documentElement.dataset.dvState).toBe('monday');
    expect(window.localStorage.getItem(DV_DIAL_STORAGE_KEY)).toBe('monday');
  });

  it('restores a persisted Saturday', async () => {
    window.localStorage.setItem(DV_DIAL_STORAGE_KEY, 'saturday');
    const { getByRole } = render(<DelayVectorDial />);
    const dial = getByRole('button', { name: /The dial/i });
    // The sync effect is deferred one tick.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(dial.getAttribute('aria-pressed')).toBe('true');
  });

  it('reduce-flash toggle stamps the attribute and persists', () => {
    const { getByRole } = render(<DelayVectorDial />);
    const toggle = getByRole('button', { name: 'Reduce flashing' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    expect(document.documentElement.dataset.dvFlash).toBe('reduced');
    expect(window.localStorage.getItem(DV_FLASH_STORAGE_KEY)).toBe('1');
    fireEvent.click(toggle);
    expect(document.documentElement.dataset.dvFlash).toBeUndefined();
    expect(window.localStorage.getItem(DV_FLASH_STORAGE_KEY)).toBeNull();
  });
});

describe('DelayVectorSignalLock', () => {
  it('shows on a first visit and auto-dismisses inside the 1.5s budget', () => {
    vi.useFakeTimers();
    const { getByRole, queryByRole, getByText } = render(<DelayVectorSignalLock />);
    act(() => {
      vi.advanceTimersByTime(10);
    });
    expect(getByRole('dialog', { name: 'Acquiring signal' })).toBeTruthy();
    expect(getByText('ACQUIRING SIGNAL…')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(getByText('LOCK')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem(DV_SIGNAL_LOCK_KEY)).toBe('1');
  });

  it('never renders on a return visit', () => {
    window.localStorage.setItem(DV_SIGNAL_LOCK_KEY, '1');
    vi.useFakeTimers();
    const { queryByRole } = render(<DelayVectorSignalLock />);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(queryByRole('dialog')).toBeNull();
  });

  it('is skippable', () => {
    vi.useFakeTimers();
    const { getByRole, queryByRole } = render(<DelayVectorSignalLock />);
    act(() => {
      vi.advanceTimersByTime(10);
    });
    fireEvent.click(getByRole('button', { name: 'Skip' }));
    expect(queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem(DV_SIGNAL_LOCK_KEY)).toBe('1');
  });
});
