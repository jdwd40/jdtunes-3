import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getAlbumBySlug, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { TrackRow, EmptyState } from '@/components/TrackCard';
import { PlayAllButton } from '@/components/TrackActions';
import { formatDuration } from '@/lib/format';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const album = await getAlbumBySlug(slug);
  return album ? { title: album.title } : { title: 'Album not found' };
}

export default async function AlbumPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const album = await getAlbumBySlug(slug);
  if (!album) notFound();
  const queue = album.tracks.map(toQueueTrack);
  const totalSeconds = album.tracks.reduce((s, t) => s + (t.duration_seconds || 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="aspect-square w-full max-w-xs overflow-hidden rounded-xl bg-[var(--surface)] shadow-2xl">
          {album.cover_path && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={getPublicImageUrl(album.cover_path) || ''} alt={`${album.title} cover`} className="h-full w-full object-cover" />
          )}
        </div>
        <div className="flex flex-1 flex-col justify-end gap-3">
          <span className="text-xs uppercase tracking-wider text-[var(--text-dim)]">Album</span>
          <h1 className="text-3xl font-bold">{album.title}</h1>
          <p className="text-xs text-[var(--text-dim)]">
            {album.tracks.length} tracks · {formatDuration(totalSeconds)}
          </p>
          {queue.length > 0 && <PlayAllButton tracks={queue} label="Play album" />}
        </div>
      </div>

      {album.tracks.length === 0 ? (
        <EmptyState title="This album has no tracks yet" />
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
