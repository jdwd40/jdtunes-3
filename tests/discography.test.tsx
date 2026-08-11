// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Discography } from '@/components/Discography';
import { KLuvHome } from '@/components/KLuvHome';
import { DelayVectorHome } from '@/components/DelayVectorHome';
import { PlayerProvider, usePlayer } from '@/components/player/PlayerProvider';
import type { BrowseAlbum, QueueTrack } from '@/lib/catalogue';
import type { Site } from '@/lib/types';

// Issue #13 regression coverage: the public discography shows one immediately
// identifiable selected album (artwork, title, metadata, complete ordered
// track listing, Play Album) with the other releases visible and selectable,
// on Freqdom (shared component), K-LUV and Delay Vector (themed integration).

function makeTrack(id: string, albumPrefix: string, index: number): QueueTrack {
  return {
    id,
    title: `${albumPrefix} ${String(index + 1).padStart(2, '0')}`,
    artists: [{ name: 'Artist', slug: 'artist' }],
    imageUrl: null,
    streamUrl: `/api/tracks/${id}/stream`,
    durationSeconds: 100,
  };
}

function makeAlbum(id: string, title: string, trackTotal: number, overrides: Partial<BrowseAlbum> = {}): BrowseAlbum {
  const tracks = Array.from({ length: trackTotal }, (_, i) => makeTrack(`${id}-t${i + 1}`, title, i));
  return {
    id,
    title,
    slug: id,
    coverUrl: null,
    artistNames: 'Artist',
    trackCount: tracks.length,
    durationSeconds: tracks.length * 100,
    tracks,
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

function renderDiscography(ui: React.ReactElement) {
  return render(
    <PlayerProvider>
      {ui}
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

describe('Discography selected release', () => {
  it('leads with the first album as the immediately identifiable selected release', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 3), makeAlbum('beta', 'Beta Album', 2)];
    renderDiscography(<Discography albums={albums} />);

    const selected = screen.getByRole('article', { name: 'Alpha Album' });
    // Artwork fallback, title, artist and metadata are all present.
    expect(within(selected).getByRole('heading', { level: 3, name: 'Alpha Album' })).toBeTruthy();
    expect(within(selected).getByText('Artist', { selector: 'p' })).toBeTruthy();
    expect(within(selected).getByText(/3 tracks/)).toBeTruthy();
    expect(within(selected).getByText(/5 min/)).toBeTruthy();
    // Controls: Play Album + album page link.
    expect(within(selected).getByRole('button', { name: 'Play album' })).toBeTruthy();
    expect(within(selected).getByRole('link', { name: /open album page/i }).getAttribute('href')).toBe(
      '/album/alpha',
    );
  });

  it('shows the cover artwork when the album has one', () => {
    renderDiscography(
      <Discography albums={[makeAlbum('alpha', 'Alpha Album', 2, { coverUrl: 'https://img/cover.jpg' })]} />,
    );
    const selected = screen.getByRole('article', { name: 'Alpha Album' });
    const img = within(selected).getByRole('img', { name: 'Alpha Album cover' });
    expect(img.getAttribute('src')).toBe('https://img/cover.jpg');
  });

  it('renders the complete ordered track listing of the selected album — no truncation', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 25)];
    const { container } = renderDiscography(<Discography albums={albums} />);

    const links = [...container.querySelectorAll('a[href^="/track/"]')];
    expect(links).toHaveLength(25);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(
      albums[0].tracks.map((t) => `/track/${t.id}`),
    );
  });

  it('Play album queues the exact complete ordered collection that is displayed', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 12)];
    const { container } = renderDiscography(<Discography albums={albums} />);

    const displayedIds = [...container.querySelectorAll('a[href^="/track/"]')].map((a) =>
      (a.getAttribute('href') || '').replace('/track/', ''),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play album' }));

    expect(player.queue.map((t) => t.id)).toEqual(displayedIds);
    expect(player.queue.map((t) => t.id)).toEqual(albums[0].tracks.map((t) => t.id));
    expect(player.index).toBe(0);
    expect(player.playing).toBe(true);
  });

  it('marks a featured album with a visible badge', () => {
    renderDiscography(
      <Discography albums={[makeAlbum('alpha', 'Alpha Album', 1)]} featuredIds={new Set(['alpha'])} />,
    );
    expect(screen.getByText('Featured')).toBeTruthy();
  });

  it('handles an empty selected album honestly — no Play Album, clear note', () => {
    renderDiscography(<Discography albums={[makeAlbum('alpha', 'Alpha Album', 0)]} />);
    expect(screen.queryByRole('button', { name: 'Play album' })).toBeNull();
    expect(screen.getByText(/This album has no tracks yet/)).toBeTruthy();
  });
});

describe('Discography release selection', () => {
  it('lists the other releases visibly with an accessible selector', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 2), makeAlbum('beta', 'Beta Album', 2)];
    renderDiscography(<Discography albums={albums} />);

    expect(screen.getByText('More releases')).toBeTruthy();
    const selector = screen.getByRole('list', { name: 'Select a release' });
    const buttons = within(selector).getAllByRole('button');
    expect(buttons).toHaveLength(2);
    // The selected release is identifiable both to assistive tech and visually.
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('false');
    expect(within(selector).getByText('Selected')).toBeTruthy();
  });

  it('selecting another release loads it with its complete ordered listing', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 3), makeAlbum('beta', 'Beta Album', 14)];
    const { container } = renderDiscography(<Discography albums={albums} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show Beta Album' }));

    // The panel now shows Beta Album with every one of its tracks in order.
    expect(screen.getByRole('article', { name: 'Beta Album' })).toBeTruthy();
    const links = [...container.querySelectorAll('a[href^="/track/"]')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(
      albums[1].tracks.map((t) => `/track/${t.id}`),
    );
    // Selection state follows; playback is untouched until a play control is pressed.
    expect(screen.getByRole('button', { name: /Beta Album, currently selected/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Show Alpha Album' }).getAttribute('aria-pressed')).toBe('false');
    expect(player.queue).toEqual([]);
    expect(player.current).toBeNull();
  });

  it('Play album after switching queues the newly selected album, in order', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 2), makeAlbum('beta', 'Beta Album', 4)];
    renderDiscography(<Discography albums={albums} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show Beta Album' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play album' }));

    expect(player.queue.map((t) => t.id)).toEqual(albums[1].tracks.map((t) => t.id));
    expect(player.index).toBe(0);
    expect(player.playing).toBe(true);
  });

  it('honours a server-supplied default selection (issue #14 seam)', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 1), makeAlbum('beta', 'Beta Album', 2)];
    renderDiscography(<Discography albums={albums} defaultAlbumId="beta" />);
    expect(screen.getByRole('article', { name: 'Beta Album' })).toBeTruthy();
  });

  it('falls back to the first album when the default id is unknown', () => {
    const albums = [makeAlbum('alpha', 'Alpha Album', 1), makeAlbum('beta', 'Beta Album', 2)];
    renderDiscography(<Discography albums={albums} defaultAlbumId="nope" />);
    expect(screen.getByRole('article', { name: 'Alpha Album' })).toBeTruthy();
  });

  it('omits the selector entirely when there is only one release', () => {
    renderDiscography(<Discography albums={[makeAlbum('alpha', 'Alpha Album', 2)]} />);
    expect(screen.queryByRole('list', { name: 'Select a release' })).toBeNull();
    expect(screen.queryByText('More releases')).toBeNull();
  });

  it('renders nothing without albums (callers own the empty state)', () => {
    const { container } = renderDiscography(<Discography albums={[]} />);
    expect(container.querySelector('.discography')).toBeNull();
  });
});

const emptyFeatures = { tracks: [], artists: [], albums: [], playlists: [] };

describe('Discography on the K-LUV home', () => {
  const kluvSite: Site = {
    id: 'site-kluv',
    slug: 'kluv',
    domain: 'k-luv.com',
    name: 'K-LUV',
    logo_url: null,
    description: null,
    theme_config: {},
    is_active: true,
    created_at: '',
    updated_at: '',
  };

  it('keeps the K-LUV albums section identity with the themed discography inside', () => {
    const albums = [makeAlbum('alpha', 'Rose LP', 2), makeAlbum('beta', 'Velvet EP', 3)];
    const { container } = renderDiscography(
      <KLuvHome site={kluvSite} features={emptyFeatures} albums={albums} latest={[]} />,
    );

    // K-LUV section scaffolding is intact…
    expect(screen.getByRole('heading', { level: 2, name: 'Albums' })).toBeTruthy();
    expect(screen.getByText('The records')).toBeTruthy();
    // …and the discography carries the K-LUV theme hook and voice.
    expect(container.querySelector('.kluv-discography')).toBeTruthy();
    expect(screen.getByText('Pick another record')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Rose LP' })).toBeTruthy();
  });
});

describe('Discography on the Delay Vector home', () => {
  it('adds the releases shelf with the dv theme hook while preserving existing sections', () => {
    const albums = [makeAlbum('alpha', 'Signal LP', 3), makeAlbum('beta', 'Static EP', 2)];
    const { container } = renderDiscography(
      <DelayVectorHome features={emptyFeatures} albums={albums} latest={[]} />,
    );

    // The new shelf is present with Delay Vector copy and the theme hook.
    expect(screen.getByRole('heading', { level: 2, name: 'Releases' })).toBeTruthy();
    expect(screen.getByText('Other releases on this frequency')).toBeTruthy();
    expect(container.querySelector('.dv-discography')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Signal LP' })).toBeTruthy();

    // Existing Delay Vector identity is untouched: hero, player, firm, rent…
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Transmission player' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Meet the crew' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Rent is the sentence' })).toBeTruthy();
  });

  it('omits the shelf (only) when Delay Vector has no albums', () => {
    const { container } = renderDiscography(
      <DelayVectorHome features={emptyFeatures} albums={[]} latest={[]} />,
    );
    expect(container.querySelector('.dv-discography')).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Releases' })).toBeNull();
    // The rest of the landing page still renders.
    expect(screen.getByRole('heading', { level: 2, name: 'Transmission player' })).toBeTruthy();
  });
});
