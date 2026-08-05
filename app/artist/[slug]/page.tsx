import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getArtistBySlug, getTracksByArtist, getAlbumsByArtist, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { TrackRow, EmptyState } from '@/components/TrackCard';
import { PlayAllButton } from '@/components/TrackActions';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const artist = await getArtistBySlug(slug);
  return artist ? { title: artist.name, description: artist.bio || `Tracks by ${artist.name}` } : { title: 'Artist not found' };
}

export default async function ArtistPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const artist = await getArtistBySlug(slug);
  if (!artist) notFound();
  const [tracks, albums] = await Promise.all([getTracksByArtist(artist.id), getAlbumsByArtist(artist.id)]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col items-start gap-6 sm:flex-row">
        <div className="h-40 w-40 overflow-hidden rounded-full bg-[var(--surface)]">
          {artist.image_path && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={getPublicImageUrl(artist.image_path) || ''} alt={artist.name} className="h-full w-full object-cover" />
          )}
        </div>
        <div className="flex flex-col justify-center gap-2">
          <h1 className="text-3xl font-bold">{artist.name}</h1>
          {artist.bio && <p className="max-w-2xl whitespace-pre-wrap text-sm text-[var(--text-muted)]">{artist.bio}</p>}
          {tracks.length > 0 && <PlayAllButton tracks={tracks.map(toQueueTrack)} label="Play all tracks" />}
        </div>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Tracks</h2>
        {tracks.length === 0 ? (
          <EmptyState title="No tracks for this artist yet" />
        ) : (
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
            {tracks.map((t, i) => (
              <TrackRow key={t.id} track={toQueueTrack(t)} index={i} />
            ))}
          </div>
        )}
      </section>

      {albums.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Albums</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {albums.map((al) => (
              <Link
                key={al.id}
                href={`/album/${al.slug}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3 hover:border-[var(--border-light)]"
              >
                <div className="mb-2 aspect-square overflow-hidden rounded-md bg-[var(--surface)]">
                  {al.cover_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={getPublicImageUrl(al.cover_path) || ''} alt={al.title} className="h-full w-full object-cover" loading="lazy" />
                  )}
                </div>
                <span className="text-sm font-medium">{al.title}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
