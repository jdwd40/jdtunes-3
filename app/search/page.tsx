import Link from 'next/link';
import { searchCatalogue, toQueueTrack } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { getActiveSite } from '@/lib/site';
import { requireDelayVectorPageUser } from '@/lib/delayvector-guard';
import { EmptyState } from '@/components/TrackCard';
import { TrackList } from '@/components/TrackList';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Search' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  // DelayVector is behind authentication; no-op for Freqdom/K-LUV.
  await requireDelayVectorPageUser();
  const { q } = await searchParams;
  const queryText = (q || '').trim();
  const site = await getActiveSite();
  const results = queryText ? await searchCatalogue(site.id, queryText) : null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Search</h1>
      <form action="/search" method="get" className="flex gap-2">
        <input
          type="search"
          name="q"
          defaultValue={queryText}
          placeholder="Search tracks and artists…"
          autoFocus
          className="w-full max-w-lg rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-4 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <button type="submit" className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]">
          Search
        </button>
      </form>

      {results && (
        <>
          <section>
            <h2 className="mb-2 text-lg font-semibold">Tracks</h2>
            {results.tracks.length === 0 ? (
              <EmptyState title={`No tracks match “${queryText}”`} />
            ) : (
              <TrackList tracks={results.tracks.map(toQueueTrack)} numbered={false} />
            )}
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">Artists</h2>
            {results.artists.length === 0 ? (
              <EmptyState title={`No artists match “${queryText}”`} />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {results.artists.map((a) => (
                  <Link
                    key={a.id}
                    href={`/artist/${a.slug}`}
                    className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3 hover:border-[var(--border-light)]"
                  >
                    <div className="h-10 w-10 overflow-hidden rounded-full bg-[var(--surface)]">
                      {a.image_path && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={getPublicImageUrl(a.image_path) || ''} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <span className="truncate text-sm font-medium">{a.name}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
