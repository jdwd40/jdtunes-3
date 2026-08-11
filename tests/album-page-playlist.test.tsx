// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider';
import type { AlbumWithTracks, TrackWithArtists } from '@/lib/types';

// Issue #11 regression coverage at the presentation layer: the album page must
// render every track of the album (no presentation loss) and "Play whole album"
// must queue the exact same complete ordered collection that is displayed.

const mocks = vi.hoisted(() => {
  const trackCount = 30;
  const tracks: TrackWithArtists[] = Array.from({ length: trackCount }, (_, i) => ({
    id: `cap-${i}`,
    site_id: 'site-1',
    title: `CAP ${String(i).padStart(2, '0')}`,
    audio_path: `jdtunes-audio/cap-${i}.mp3`,
    image_path: '',
    genre: null,
    lyrics: null,
    description: null,
    youtube_id: null,
    duration_seconds: 60,
    file_size_bytes: 100,
    play_count: 0,
    favourite_count: 0,
    download_count: 0,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    artists: [],
  }));
  const album: AlbumWithTracks = {
    id: 'album-cap',
    site_id: 'site-1',
    title: 'CAP Album',
    slug: 'cap-album',
    cover_path: null,
    position: 0,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    tracks,
  };
  return { album, trackCount };
});

vi.mock('@/lib/site', () => ({
  getActiveSite: async () => ({ id: 'site-1', slug: 'freqdom', name: 'Freqdom', theme_config: {} }),
}));
vi.mock('@/lib/storage', () => ({ getPublicImageUrl: () => null }));
vi.mock('@/lib/catalogue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/catalogue')>();
  return { ...actual, getAlbumBySlug: async () => mocks.album };
});

import AlbumPage from '@/app/album/[slug]/page';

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

beforeEach(() => {
  installAudioStub();
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderAlbumPage() {
  const ui = await AlbumPage({ params: Promise.resolve({ slug: 'cap-album' }) });
  return render(
    <PlayerProvider>
      {ui}
      <Probe />
    </PlayerProvider>,
  );
}

describe('album page complete playlist (issue #11)', () => {
  it('renders every album track in order, with no presentation loss', async () => {
    const { container } = await renderAlbumPage();

    const links = [...container.querySelectorAll('a[href^="/track/"]')];
    expect(links.length).toBe(mocks.trackCount);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(mocks.album.tracks.map((t) => `/track/${t.id}`));

    // Header count reflects the full album, not a truncated page of it.
    expect(screen.getByText(new RegExp(`^${mocks.trackCount} tracks`))).toBeTruthy();
  });

  it('Play whole album queues the exact same complete ordered collection shown', async () => {
    const { container } = await renderAlbumPage();

    const displayedIds = [...container.querySelectorAll('a[href^="/track/"]')].map((a) =>
      (a.getAttribute('href') || '').replace('/track/', ''),
    );
    fireEvent.click(screen.getByRole('button', { name: /play whole album/i }));

    expect(player.queue.map((t) => t.id)).toEqual(displayedIds);
    expect(player.queue.map((t) => t.id)).toEqual(mocks.album.tracks.map((t) => t.id));
    expect(player.index).toBe(0);
    expect(player.playing).toBe(true);
  });

  it('starting a middle track still queues the whole album in order', async () => {
    await renderAlbumPage();

    const middle = mocks.album.tracks[Math.floor(mocks.trackCount / 2)];
    fireEvent.click(screen.getByRole('button', { name: `Play ${middle.title}` }));

    expect(player.queue.map((t) => t.id)).toEqual(mocks.album.tracks.map((t) => t.id));
    expect(player.current?.id).toBe(middle.id);
  });
});
