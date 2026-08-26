import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Download } from 'lucide-react';
import { getTrackById, getCommentsForTrack, getFavouriteTrackIds, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { getCurrentUser } from '@/lib/auth';
import { getActiveSite } from '@/lib/site';
import { requireDelayVectorPageUser } from '@/lib/delayvector-guard';
import { PlayTrackButton, AddToQueueButton } from '@/components/TrackActions';
import { TrackDetailsSync } from '@/components/TrackDetailsSync';
import { FavouriteButton } from '@/components/FavouriteButton';
import { CommentsSection } from '@/components/CommentsSection';
import { YouTubeEmbed } from '@/components/YouTubeEmbed';
import { formatBytes, formatDuration } from '@/lib/format';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const site = await getActiveSite();
  const track = await getTrackById(site.id, id);
  if (!track) return { title: 'Track not found' };
  const artists = track.artists.map((a) => a.name).join(', ');
  return {
    title: `${track.title} — ${artists}`,
    description: track.description || `Listen to ${track.title} by ${artists} on Freqdom.`,
    openGraph: {
      title: `${track.title} — ${artists}`,
      images: track.image_path ? [getPublicImageUrl(track.image_path) || ''] : [],
    },
  };
}

export default async function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  // DelayVector is behind authentication; no-op for Freqdom/K-LUV.
  await requireDelayVectorPageUser();
  const { id } = await params;
  const site = await getActiveSite();
  const [track, user] = await Promise.all([getTrackById(site.id, id), getCurrentUser()]);
  if (!track) notFound();

  const [comments, favIds] = await Promise.all([
    getCommentsForTrack(track.id, user?.role === 'admin'),
    user ? getFavouriteTrackIds(user.id) : Promise.resolve([] as string[]),
  ]);

  const qt = toQueueTrack(track);

  return (
    <div className="space-y-8">
      <TrackDetailsSync trackId={track.id} />
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="aspect-square w-full max-w-xs overflow-hidden rounded-xl bg-[var(--surface)] shadow-2xl">
          {track.image_path && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={getPublicImageUrl(track.image_path) || ''} alt={`${track.title} cover`} className="h-full w-full object-cover" />
          )}
        </div>
        <div className="flex flex-1 flex-col justify-end gap-3">
          {track.genre && <span className="text-xs uppercase tracking-wider text-[var(--text-dim)]">{track.genre}</span>}
          <h1 className="text-3xl font-bold">{track.title}</h1>
          <p className="text-[var(--text-muted)]">
            {track.artists.map((a, i) => (
              <span key={a.id}>
                {i > 0 && ', '}
                <Link href={`/artist/${a.slug}`} className="hover:text-[var(--accent-hover)] hover:underline">
                  {a.name}
                </Link>
              </span>
            ))}
          </p>
          <p className="text-xs text-[var(--text-dim)]">
            {formatDuration(track.duration_seconds)} · {formatBytes(track.file_size_bytes)} · {track.play_count} plays ·{' '}
            {track.download_count} downloads
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <PlayTrackButton track={qt} className="h-12 w-12" size={20} />
            <AddToQueueButton track={qt} />
            <FavouriteButton
              trackId={track.id}
              initialFavourited={favIds.includes(track.id)}
              initialCount={track.favourite_count}
              signedIn={!!user}
            />
            <a
              href={`/api/tracks/${track.id}/download`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-light)] px-3 py-1.5 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
              download
            >
              <Download size={15} /> Download
            </a>
          </div>
        </div>
      </div>

      {track.description && (
        <section>
          <h2 className="mb-1 text-lg font-semibold">About</h2>
          <p className="whitespace-pre-wrap text-sm text-[var(--text-muted)]">{track.description}</p>
        </section>
      )}

      {track.youtube_id && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Video</h2>
          <div className="max-w-2xl">
            <YouTubeEmbed videoId={track.youtube_id} />
          </div>
        </section>
      )}

      {track.lyrics && (
        <section>
          <h2 className="mb-1 text-lg font-semibold">Lyrics</h2>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--text-muted)]">{track.lyrics}</pre>
        </section>
      )}

      <CommentsSection
        trackId={track.id}
        comments={comments.map((c) => ({
          id: c.id,
          body: c.body,
          created_at: String(c.created_at),
          updated_at: String(c.updated_at),
          user_id: c.user_id,
          user_email: c.user_email,
          has_open_report: c.has_open_report,
        }))}
        currentUserId={user?.id || null}
        isAdmin={user?.role === 'admin'}
        signedIn={!!user}
      />
    </div>
  );
}
