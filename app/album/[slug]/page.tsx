import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Disc3 } from 'lucide-react';
import { getAlbumBySlug, toQueueTrack } from '@/lib/catalogue';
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
  const album = await getAlbumBySlug(site.id, slug);
  if (!album) return { title: 'Album not found' };
  const artists = uniqueArtists(album.tracks)
    .map((a) => a.name)
    .join(', ');
  return {
    title: album.title,
    description: artists ? `${album.title} — album by ${artists} on Freqdom Player.` : `${album.title} on Freqdom Player.`,
  };
}

function uniqueArtists(tracks: { artists: { name: string; slug: string }[] }[]) {
  const seen = new Map<string, { name: string; slug: string }>();
  for (const t of tracks) {
    for (const a of t.artists || []) {
      if (a?.slug && !seen.has(a.slug)) seen.set(a.slug, { name: a.name, slug: a.slug });
    }
  }
  return [...seen.values()];
}

export default async function AlbumPage({ params }: { params: Promise<{ slug: string }> }) {
  // DelayVector is behind authentication; no-op for Freqdom/K-LUV.
  await requireDelayVectorPageUser();
  const { slug } = await params;
  const site = await getActiveSite();
  const album = await getAlbumBySlug(site.id, slug);
  if (!album) notFound();
  const queue = album.tracks.map(toQueueTrack);
  const artists = uniqueArtists(album.tracks);
  const totalSeconds = album.tracks.reduce((s, t) => s + (t.duration_seconds || 0), 0);
  const coverUrl = getPublicImageUrl(album.cover_path);

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-6 sm:flex-row sm:items-end">
        <div className="aspect-square w-full max-w-[240px] shrink-0 overflow-hidden rounded-xl bg-[var(--surface)] shadow-2xl">
          {coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverUrl} alt={`${album.title} cover`} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--text-dim)]">
              <Disc3 size={64} strokeWidth={1.25} />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">Album</span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{album.title}</h1>
          {artists.length > 0 && (
            <p className="text-sm text-[var(--text-muted)]">
              {artists.map((a, i) => (
                <span key={a.slug}>
                  {i > 0 && ' · '}
                  <Link href={`/artist/${a.slug}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-hover)]">
                    {a.name}
                  </Link>
                </span>
              ))}
            </p>
          )}
          <p className="text-xs text-[var(--text-dim)]">
            {album.tracks.length} {album.tracks.length === 1 ? 'track' : 'tracks'}
            {totalSeconds > 0 && ` · ${formatTotalDuration(totalSeconds)}`}
          </p>
          {queue.length > 0 && <PlayAllButton tracks={queue} label="Play whole album" />}
        </div>
      </header>

      {queue.length === 0 ? (
        <EmptyState title="This album has no tracks yet" hint="Tracks added to this album will show up here." />
      ) : (
        <TrackList tracks={queue} />
      )}
    </div>
  );
}
