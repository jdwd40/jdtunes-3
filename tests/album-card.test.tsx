// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AlbumCard } from '@/components/AlbumCard';
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider';
import type { BrowseAlbum } from '@/lib/catalogue';
import type { QueueTrack } from '@/lib/catalogue';

// Regression coverage for Issue #2's public browsing requirements: each album
// card links to its detail page and can start a play-all of that album straight
// from the browse grid, on mobile as well as desktop.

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

function makeAlbum(overrides: Partial<BrowseAlbum> = {}): BrowseAlbum {
  return {
    id: 'album-1',
    title: 'Test Album',
    slug: 'test-album',
    coverUrl: null,
    artistNames: 'Artist',
    trackCount: 2,
    durationSeconds: 200,
    tracks: [makeTrack('t1'), makeTrack('t2')],
    ...overrides,
  };
}

/** Same jsdom media stub as the player-provider tests. */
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

let player: ReturnType<typeof usePlayer>;

function Probe() {
  const value = usePlayer();
  useEffect(() => {
    player = value;
  });
  return null;
}

function renderCard(album: BrowseAlbum) {
  return render(
    <PlayerProvider>
      <AlbumCard album={album} />
      <Probe />
    </PlayerProvider>,
  );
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

describe('AlbumCard browsing', () => {
  it('links the card to the album detail page', () => {
    renderCard(makeAlbum());
    const link = screen.getByRole('link', { name: /test album/i });
    expect(link.getAttribute('href')).toBe('/album/test-album');
  });

  it('shows the track count for multi-track albums', () => {
    renderCard(makeAlbum());
    expect(screen.getAllByText(/2 tracks/).length).toBeGreaterThan(0);
  });

  it('renders an empty album without a play button', () => {
    renderCard(makeAlbum({ trackCount: 0, durationSeconds: 0, tracks: [] }));
    expect(screen.queryByRole('button', { name: /play album/i })).toBeNull();
    expect(screen.getByText(/no tracks yet/i)).toBeTruthy();
  });
});

describe('AlbumCard play-all from the browse grid', () => {
  it('queues the whole album and starts at the first track', () => {
    renderCard(makeAlbum());
    fireEvent.click(screen.getByRole('button', { name: 'Play album Test Album' }));

    expect(player.current?.id).toBe('t1');
    expect(player.queue.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(player.index).toBe(0);
    expect(player.playing).toBe(true);
  });

  it('switches queue when a different album is played', () => {
    render(
      <PlayerProvider>
        <AlbumCard album={makeAlbum()} />
        <AlbumCard album={makeAlbum({ id: 'album-2', title: 'Second Album', slug: 'second-album', tracks: [makeTrack('x1')] })} />
        <Probe />
      </PlayerProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play album Test Album' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play album Second Album' }));

    expect(player.queue.map((t) => t.id)).toEqual(['x1']);
    expect(player.current?.id).toBe('x1');
  });

  it('keeps the play button visible without hover (mobile usability)', () => {
    renderCard(makeAlbum());
    const button = screen.getByRole('button', { name: 'Play album Test Album' });
    // Hover-reveal is gated behind the `sm:` breakpoint, so on small screens the
    // button must not start hidden.
    expect(button.className).not.toMatch(/(^|\s)opacity-0(\s|$)/);
  });
});
