import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getPlaylistBySlug, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { TrackRow, EmptyState } from '@/components/TrackCard';
import { PlayAllButton } from '@/components/TrackActions';
import { formatDuration } from '@/lib/format';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const playlist = await getPlaylistBySlug(slug);
  return playlist ? { title: playlist.title } : { title: 'Playlist not found' };
}

export default async function PlaylistPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const playlist = await getPlaylistBySlug(slug);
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
          <span className="text-xs uppercase tracking-wider text-[var(--text-dim)]">Playlist</span>
          <h1 className="text-3xl font-bold">{playlist.title}</h1>
          <p className="text-xs text-[var(--text-dim)]">
            {playlist.tracks.length} tracks · {formatDuration(totalSeconds)}
          </p>
          {queue.length > 0 && <PlayAllButton tracks={queue} label="Play playlist" />}
        </div>
      </div>

      {playlist.tracks.length === 0 ? (
        <EmptyState title="This playlist has no tracks yet" />
      ) : (
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          {queue.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
