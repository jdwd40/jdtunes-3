// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { KLuvGallery } from '@/components/KLuvGallery';
import { KLuvHome } from '@/components/KLuvHome';
import { KLUV_GALLERY_IMAGES, kluvImageAlt } from '@/lib/kluv';
import type { Site, TrackWithArtists } from '@/lib/types';

afterEach(cleanup);

const site: Site = {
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

const emptyFeatures = { tracks: [], artists: [], albums: [], playlists: [] };

function makeTrack(id: string, title: string): TrackWithArtists {
  return {
    id,
    site_id: 'site-kluv',
    title,
    audio_path: `jdtunes-audio/${id}.mp3`,
    image_path: '',
    genre: null,
    lyrics: null,
    description: null,
    youtube_id: null,
    duration_seconds: 200,
    file_size_bytes: 1000,
    play_count: 0,
    favourite_count: 0,
    download_count: 0,
    created_at: '',
    updated_at: '',
    artists: [
      {
        id: 'artist-1',
        site_id: 'site-kluv',
        name: 'K-LUV',
        slug: 'k-luv',
        image_path: null,
        bio: null,
        created_at: '',
        updated_at: '',
      },
    ],
  };
}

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

describe('KLuvGallery', () => {
  it('renders every manifest image as a visible, labelled tile', () => {
    const { getByRole, getAllByRole } = render(<KLuvGallery images={KLUV_GALLERY_IMAGES} />);
    const grid = getByRole('list', { name: 'K-LUV photo gallery' });
    const tiles = within(grid).getAllByRole('button');
    expect(tiles).toHaveLength(51);
    const images = getAllByRole('img');
    expect(images).toHaveLength(51);
    images.forEach((img, index) => {
      expect(img.getAttribute('alt')).toBe(kluvImageAlt(KLUV_GALLERY_IMAGES[index], index));
      expect(img.getAttribute('src')).toMatch(/^\/k-luv\/images\//);
    });
  });

  it('opens a keyboard-accessible lightbox with next/previous and wrap-around', () => {
    const { getByRole, getByLabelText, queryByRole } = render(
      <KLuvGallery images={KLUV_GALLERY_IMAGES} />,
    );
    expect(queryByRole('dialog')).toBeNull();

    const grid = getByRole('list', { name: 'K-LUV photo gallery' });
    const firstTile = within(grid).getAllByRole('button')[0];
    fireEvent.click(firstTile);

    const dialog = getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(within(dialog).getByText('1 / 51')).toBeTruthy();

    fireEvent.click(getByLabelText('Next photo'));
    expect(within(dialog).getByText('2 / 51')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(within(dialog).getByText('1 / 51')).toBeTruthy();

    // Wrap-around: previous from the first photo lands on the last.
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(within(dialog).getByText('51 / 51')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(within(dialog).getByText('1 / 51')).toBeTruthy();
  });

  it('closes on Escape and returns focus to the triggering tile', () => {
    const { getByRole, queryByRole } = render(<KLuvGallery images={KLUV_GALLERY_IMAGES} />);
    const grid = getByRole('list', { name: 'K-LUV photo gallery' });
    const tile = within(grid).getAllByRole('button')[4];
    fireEvent.click(tile);
    expect(getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(tile);
  });

  it('closes via the close button', () => {
    const { getByRole, getByLabelText, queryByRole } = render(
      <KLuvGallery images={KLUV_GALLERY_IMAGES} />,
    );
    const grid = getByRole('list', { name: 'K-LUV photo gallery' });
    fireEvent.click(within(grid).getAllByRole('button')[0]);
    fireEvent.click(getByLabelText('Close photo viewer'));
    expect(queryByRole('dialog')).toBeNull();
  });
});

describe('KLuvHome', () => {
  it('stays useful with an empty catalogue: hero, honest player empty state, full gallery', () => {
    const { getByRole, getByText, getByLabelText } = render(
      <KLuvHome site={site} features={emptyFeatures} albums={[]} latest={[]} />,
    );
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Polished pop, straight from K-LUV.');
    // Explicit listen section with an honest empty state instead of a void.
    expect(getByText('The K-LUV catalogue is on its way')).toBeTruthy();
    expect(getByLabelText('No tracks yet')).toBeTruthy();
    expect(getByLabelText('No albums yet')).toBeTruthy();
    // Gallery is always present with all 51 photos.
    expect(getByRole('list', { name: 'K-LUV photo gallery' })).toBeTruthy();
  });

  it('offers obvious play actions when tracks exist', () => {
    installAudioStub();
    const latest = [makeTrack('t1', 'Rose Quartz'), makeTrack('t2', 'Neon Velvet')];
    const { getByRole, getByLabelText } = render(
      <PlayerProvider>
        <KLuvHome site={site} features={emptyFeatures} albums={[]} latest={latest} />
      </PlayerProvider>,
    );
    expect(getByRole('button', { name: /Play the selection/ })).toBeTruthy();
    expect(getByLabelText('Play Rose Quartz')).toBeTruthy();
    expect(getByLabelText('Play Neon Velvet')).toBeTruthy();
  });

  it('honours hero copy overrides from the site theme_config', () => {
    const themed: Site = {
      ...site,
      theme_config: { hero_title: 'Custom K-LUV title.', hero_kicker: 'CUSTOM KICKER' },
    };
    const { getByRole, getByText } = render(
      <KLuvHome site={themed} features={emptyFeatures} albums={[]} latest={[]} />,
    );
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Custom K-LUV title.');
    expect(getByText('CUSTOM KICKER')).toBeTruthy();
  });
});
