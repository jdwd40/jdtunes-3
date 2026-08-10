// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { DelayVectorBlock } from '@/components/DelayVectorBlock';
import { DelayVectorDial } from '@/components/DelayVectorDial';
import { DelayVectorFirm } from '@/components/DelayVectorFirm';
import { DelayVectorSignalLock } from '@/components/DelayVectorSignalLock';
import { DELAY_VECTOR_MEMBERS } from '@/lib/delayvector';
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
  it('renders one labelled row per track — no empty window slabs', () => {
    const { getAllByRole, container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={tracks} />
      </PlayerProvider>,
    );
    const buttons = getAllByRole('button');
    expect(buttons).toHaveLength(3);
    // Every row visibly carries catalogue number, title and duration — the
    // section can never read as a grid of empty blocks.
    const rows = container.querySelectorAll('.dv-block-row');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('DV—001');
    expect(rows[0].textContent).toContain('Stairwell');
    expect(rows[0].textContent).toContain('2:17');
    // No window-slab markup survives anywhere in the block.
    expect(container.querySelector('.dv-window')).toBeNull();
    expect(container.querySelector('.dv-window-dark')).toBeNull();
    expect(container.querySelector('.dv-block-grid')).toBeNull();
  });

  it('shows the unwritten flats as one compact caption line, never placeholder slabs', () => {
    const { getByText, container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={tracks} />
      </PlayerProvider>,
    );
    // 3 released of a 12-floor block → 9 flats still dark, as copy only.
    expect(getByText('9 FLATS STILL DARK — NOTHING TRANSMITTED YET')).toBeTruthy();
    expect(container.querySelectorAll('.dv-block-row')).toHaveLength(3);
  });

  it('uses the singular flat when exactly one is unwritten', () => {
    const eleven = Array.from({ length: 11 }, (_, i) => makeTrack(`t${i + 1}`, `Track ${i + 1}`));
    const { getByText } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={eleven} />
      </PlayerProvider>,
    );
    expect(getByText('1 FLAT STILL DARK — NOTHING TRANSMITTED YET')).toBeTruthy();
  });

  it('omits the caption once the block is fully lit', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => makeTrack(`t${i + 1}`, `Track ${i + 1}`));
    const { container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={twelve} />
      </PlayerProvider>,
    );
    expect(container.querySelector('.dv-block-unreleased')).toBeNull();
    expect(container.querySelectorAll('.dv-block-row')).toHaveLength(12);
  });

  it('pressing a row queues the whole signal log from that track', () => {
    const { getByRole, container } = render(
      <PlayerProvider>
        <DelayVectorBlock tracks={tracks} />
      </PlayerProvider>,
    );
    fireEvent.click(getByRole('button', { name: /Play Key Meter \(DV—002\)/ }));
    // The current floor now carries the live green lamp.
    expect(container.querySelector('.dv-block-lamp-live')).toBeTruthy();
    expect(container.querySelector('.dv-block-row-current')).toBeTruthy();
    expect(getByRole('button', { name: /Pause Key Meter \(DV—002\)/ })).toBeTruthy();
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

describe('DelayVectorFirm', () => {
  it('shows a visible portrait image, name and role on every card by default — no blank placeholders', () => {
    const { container, getAllByRole } = render(<DelayVectorFirm />);
    expect(getAllByRole('button')).toHaveLength(5);
    for (const member of DELAY_VECTOR_MEMBERS) {
      const card = container.querySelector(`.dv-card[data-member='${member.key}']`);
      expect(card, `card for ${member.key}`).toBeTruthy();
      const img = card!.querySelector('img.dv-card-portrait');
      expect(img?.getAttribute('src')).toBe(member.image);
      // Real, described image — not a blank alt-less slab.
      expect(img?.getAttribute('alt')).toBe(member.alt);
      // Portrait is visible in the card face, not behind a hidden panel.
      expect(img!.closest('[hidden]')).toBeNull();
      expect(card!.textContent).toContain(member.names.join(' · '));
      expect(card!.textContent).toContain(member.epithet);
    }
  });

  it('visibly identifies the two main singers and the friend of the band', () => {
    const { container } = render(<DelayVectorFirm />);
    const epithetsOf = (key: string) =>
      container.querySelector(`.dv-card[data-member='${key}'] .dv-card-epithet`)?.textContent;
    expect(epithetsOf('sasha')).toBe('Main singer');
    expect(epithetsOf('stacey')).toBe('Main singer');
    expect(epithetsOf('libby')).toBe('Friend of the band');
  });

  it('loads every crew portrait eagerly so near-fold cards never paint blank', () => {
    const { container } = render(<DelayVectorFirm />);
    const imgs = container.querySelectorAll('img.dv-card-portrait');
    expect(imgs).toHaveLength(5);
    for (const img of imgs) {
      expect(img.getAttribute('loading')).toBe('eager');
      expect(img.getAttribute('alt')!.trim().length).toBeGreaterThan(0);
    }
  });

  it('swaps to a labelled fallback — not a blank slab — only when a portrait genuinely fails', () => {
    const { container } = render(<DelayVectorFirm />);
    const sashaCard = container.querySelector(".dv-card[data-member='sasha']")!;
    const img = sashaCard.querySelector('img.dv-card-portrait')!;
    fireEvent.error(img);
    // The failed <img> is replaced by a fallback that still identifies Sasha.
    expect(sashaCard.querySelector('img.dv-card-portrait')).toBeNull();
    const fallback = sashaCard.querySelector('.dv-card-fallback');
    expect(fallback).toBeTruthy();
    expect(fallback!.getAttribute('role')).toBe('img');
    expect(fallback!.getAttribute('aria-label')).toContain('Sasha');
    expect(fallback!.textContent).toContain('PORTRAIT OFFLINE');
    // Other cards are untouched, and the card copy is still present.
    expect(container.querySelectorAll('img.dv-card-portrait')).toHaveLength(4);
    expect(sashaCard.textContent).toContain('Main singer');
  });

  it('makes every card a button with an explicit action and correct aria wiring', () => {
    const { getAllByRole } = render(<DelayVectorFirm />);
    const buttons = getAllByRole('button', { name: /View signal/ });
    expect(buttons).toHaveLength(5);
    for (const button of buttons) {
      expect(button.getAttribute('aria-expanded')).toBe('false');
      const panelId = button.getAttribute('aria-controls');
      expect(panelId).toBeTruthy();
      const panel = document.getElementById(panelId!);
      expect(panel).toBeTruthy();
      expect(panel!.hidden).toBe(true);
    }
  });

  it('opening a card reveals the signal copy with a strong selected state and keeps the portrait visible', () => {
    const { container, getByRole, getByText } = render(<DelayVectorFirm />);
    const sasha = getByRole('button', { name: /Sasha/ });
    fireEvent.click(sasha);
    expect(sasha.getAttribute('aria-expanded')).toBe('true');
    expect(sasha.textContent).toContain('Close signal');
    const panel = document.getElementById(sasha.getAttribute('aria-controls')!);
    expect(panel!.hidden).toBe(false);
    expect(getByText(/cuts through the static/)).toBeTruthy();
    const card = container.querySelector(".dv-card[data-member='sasha']")!;
    expect(card.getAttribute('data-open')).toBe('true');
    // The portrait is still there and still visible while the panel is open.
    const img = card.querySelector('img.dv-card-portrait');
    expect(img).toBeTruthy();
    expect(img!.closest('[hidden]')).toBeNull();
    // Only one card open at a time: opening another closes the first.
    fireEvent.click(getByRole('button', { name: /Rocky/ }));
    expect(sasha.getAttribute('aria-expanded')).toBe('false');
    expect(panel!.hidden).toBe(true);
    // Toggling the open card closes it again.
    const rocky = getByRole('button', { name: /Rocky/ });
    fireEvent.click(rocky);
    expect(rocky.getAttribute('aria-expanded')).toBe('false');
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
