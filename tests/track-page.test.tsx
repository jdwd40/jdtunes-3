// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import TrackPage from '@/app/track/[id]/page';
import type { TrackWithArtists } from '@/lib/types';

/**
 * Issue #12, page side: the Song Details page renders every available detail
 * field for the requested track and hands its id to TrackDetailsSync so the
 * page can follow the player when playback advances (sync behaviour itself is
 * covered in tests/track-details-sync.test.tsx).
 */

const fixture = vi.hoisted(() => {
  const track: import('@/lib/types').TrackWithArtists = {
    id: '11111111-1111-1111-1111-111111111111',
    site_id: '22222222-2222-2222-2222-222222222222',
    title: 'Autoplay Me',
    audio_path: 'jdtunes-audio/11111111-1111-1111-1111-111111111111.mp3',
    image_path: 'jdtunes-images/11111111-1111-1111-1111-111111111111.jpg',
    genre: 'Electronic',
    lyrics: 'first line\nsecond line',
    description: 'A track used to verify Song Details rendering.',
    youtube_id: 'abc123xyz',
    duration_seconds: 185,
    file_size_bytes: 4_500_000,
    play_count: 42,
    favourite_count: 7,
    download_count: 5,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    artists: [
      {
        id: '33333333-3333-3333-3333-333333333333',
        site_id: '22222222-2222-2222-2222-222222222222',
        name: 'Detail Artist',
        slug: 'detail-artist',
        image_path: null,
        bio: null,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ],
  };
  return { track };
});

vi.mock('@/lib/catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/catalogue')>()),
  getTrackById: async () => fixture.track,
  getCommentsForTrack: async () => [],
  getFavouriteTrackIds: async () => [],
}));

vi.mock('@/lib/site', () => ({
  getActiveSite: async () => ({ id: fixture.track.site_id, slug: 'freqdom', name: 'Freqdom' }),
}));

vi.mock('@/lib/storage', () => ({
  getPublicImageUrl: (p: string | null) => (p ? `https://img.example/${p}` : null),
}));

vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () => null,
}));

vi.mock('@/app/actions/social', () => ({
  toggleFavouriteAction: vi.fn(),
  addCommentAction: vi.fn(),
  editCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  reportCommentAction: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  notFound: () => {
    throw new Error('notFound');
  },
}));

const syncProps = vi.hoisted(() => ({ trackId: undefined as string | undefined }));

vi.mock('@/components/TrackDetailsSync', () => ({
  TrackDetailsSync: ({ trackId }: { trackId: string }) => {
    syncProps.trackId = trackId;
    return <div data-testid="track-details-sync" data-track-id={trackId} />;
  },
}));

beforeEach(() => {
  syncProps.trackId = undefined;
});

afterEach(() => {
  cleanup();
});

async function renderTrackPage(track: TrackWithArtists = fixture.track) {
  const ui = await TrackPage({ params: Promise.resolve({ id: track.id }) });
  return render(<PlayerProvider>{ui}</PlayerProvider>);
}

describe('track details page', () => {
  it('renders all available detail fields for the requested track', async () => {
    const { container, getByText, getByRole } = await renderTrackPage();

    // Title + artwork.
    expect(getByRole('heading', { level: 1 }).textContent).toBe('Autoplay Me');
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe(`https://img.example/${fixture.track.image_path}`);

    // Artist link, genre, and metadata line.
    const artistLink = container.querySelector('a[href="/artist/detail-artist"]');
    expect(artistLink?.textContent).toBe('Detail Artist');
    expect(getByText('Electronic')).toBeTruthy();
    expect(getByText(/3:05 · .* · 42 plays · 5 downloads/)).toBeTruthy();

    // Description, video and lyrics sections.
    expect(getByText('About')).toBeTruthy();
    expect(getByText('A track used to verify Song Details rendering.')).toBeTruthy();
    expect(getByText('Video')).toBeTruthy();
    expect(getByText('Lyrics')).toBeTruthy();
    expect(getByText(/first line/)).toBeTruthy();

    // Download affordance for this track.
    expect(container.querySelector(`a[href="/api/tracks/${fixture.track.id}/download"]`)).toBeTruthy();
  });

  it('hands the displayed track id to TrackDetailsSync so details follow playback', async () => {
    const { getByTestId } = await renderTrackPage();

    expect(syncProps.trackId).toBe(fixture.track.id);
    expect(getByTestId('track-details-sync').getAttribute('data-track-id')).toBe(fixture.track.id);
  });
});
