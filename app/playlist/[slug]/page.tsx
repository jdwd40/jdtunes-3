import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getPlaylistBySlug, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { getActiveSite } from '@/lib/site';
import { requireDelayVectorPageUser } from '@/lib/delayvector-guard';
import { EmptyState } from '@/components/TrackCard';
import { TrackList } from '@/components/TrackList';
import { PlayAllButton } from '@/components/TrackActions';
import { formatTotalDuration } from '@/lib/format';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const site = await getActiveSite();
  const playlist = await getPlaylistBySlug(site.id, slug);
  return playlist ? { title: playlist.title } : { title: 'Playlist not found' };
}

export default async function PlaylistPage({ params }: { params: Promise<{ slug: string }> }) {
  // DelayVector is behind authentication; no-op for Freqdom/K-LUV.
  await requireDelayVectorPageUser();
  const { slug } = await params;
  const site = await getActiveSite();
  const playlist = await getPlaylistBySlug(site.id, slug);
  if (!playlist) notFound();
  const queue = playlist.tracks.map(toQueueTrack);
  const totalSeconds = playlist.tracks.reduce((s, t) => s + (t.duration_seconds || 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="flex aspect-square w-full max-w-xs items-center justify-center overflow-hidden rounded-xl bg-[var(--surface)] text-6xl text-[var(--text-dim)] shadow-2xl">
          {playlist.cover_path ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={getPublicImageUrl(playlist.cover_path) || ''} alt={`${playlist.title} cover`} className="h-full w-full object-cover" />
          ) : (
            '≡'
          )}
        </div>
        <div className="flex flex-1 flex-col justify-end gap-3">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">Playlist</span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{playlist.title}</h1>
          <p className="text-xs text-[var(--text-dim)]">
            {playlist.tracks.length} {playlist.tracks.length === 1 ? 'track' : 'tracks'}
            {totalSeconds > 0 && ` · ${formatTotalDuration(totalSeconds)}`}
          </p>
          {queue.length > 0 && <PlayAllButton tracks={queue} label="Play playlist" />}
        </div>
      </div>

      {playlist.tracks.length === 0 ? (
        <EmptyState title="This playlist has no tracks yet" />
      ) : (
        <TrackList tracks={queue} />
      )}
    </div>
  );
}
