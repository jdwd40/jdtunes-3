import Link from 'next/link';
import { getHomepageFeatures, getLatestTracks, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { TrackCard, TrackRow, EmptyState } from '@/components/TrackCard';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [features, latest] = await Promise.all([getHomepageFeatures(), getLatestTracks(12)]);
  const hasFeatured =
    features.tracks.length + features.artists.length + features.albums.length + features.playlists.length > 0;

  return (
    <div className="space-y-10">
      <section>
        <h1 className="mb-1 text-2xl font-bold">Freqdom</h1>
        <p className="text-sm text-[var(--text-muted)]">Original music, albums and curated playlists.</p>
      </section>

      {features.tracks.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Featured tracks</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {features.tracks.map((t) => (
              <TrackCard key={t.id} track={toQueueTrack(t)} />
            ))}
          </div>
        </section>
      )}

      {features.artists.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Featured artists</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {features.artists.map((a) => (
              <Link
                key={a.id}
                href={`/artist/${a.slug}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3 text-center transition hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]"
              >
                <div className="mx-auto mb-2 aspect-square w-2/3 overflow-hidden rounded-full bg-[var(--surface)]">
                  {a.image_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={getPublicImageUrl(a.image_path) || ''} alt={a.name} className="h-full w-full object-cover" loading="lazy" />
                  )}
                </div>
                <span className="text-sm font-medium">{a.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {features.albums.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Featured albums</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {features.albums.map((al) => (
              <Link
                key={al.id}
                href={`/album/${al.slug}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3 transition hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]"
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

      {features.playlists.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Featured playlists</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {features.playlists.map((p) => (
              <Link
                key={p.id}
                href={`/playlist/${p.slug}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3 transition hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]"
              >
                <div className="mb-2 flex aspect-square items-center justify-center overflow-hidden rounded-md bg-[var(--surface)] text-3xl text-[var(--text-dim)]">
                  {p.cover_path ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={getPublicImageUrl(p.cover_path) || ''} alt={p.title} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    '≡'
                  )}
                </div>
                <span className="text-sm font-medium">{p.title}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold">Latest tracks</h2>
        {latest.length === 0 ? (
          <EmptyState
            title="No tracks yet"
            hint={hasFeatured ? undefined : 'Once the first tracks are published they will appear here.'}
          />
        ) : (
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
            {latest.map((t, i) => (
              <TrackRow key={t.id} track={toQueueTrack(t)} index={i} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
