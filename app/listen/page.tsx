import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAlbumsForBrowse, getHomepageFeatures, getLatestTracks, toQueueTrack } from '@/lib/catalogue';
import { getActiveSite } from '@/lib/site';
import { requireDelayVectorPageUser } from '@/lib/delayvector-guard';
import { DELAY_VECTOR_LISTEN } from '@/lib/delayvector';
import { TrackCard } from '@/components/TrackCard';
import { TrackList } from '@/components/TrackList';
import { AlbumCard } from '@/components/AlbumCard';
import { PlayAllButton } from '@/components/TrackActions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Listen',
  description: 'Every Delay Vector transmission in one place — featured tracks, releases and the signal log.',
};

/**
 * Dedicated Delay Vector listening room. Scoped to the delayvector site only —
 * other sites on this deployment 404 here so their navigation and sitemap stay
 * unchanged. Uses the shared catalogue helpers and player queue semantics
 * (playing from any list continues through the rest of the list).
 */
export default async function ListenPage() {
  // DelayVector is behind authentication; no-op for Freqdom/K-LUV.
  await requireDelayVectorPageUser();
  const site = await getActiveSite();
  if (site.slug !== 'delayvector') notFound();

  const [features, albums, latest] = await Promise.all([
    getHomepageFeatures(site.id),
    getAlbumsForBrowse(site.id),
    getLatestTracks(site.id, 12),
  ]);

  const featuredTracks = features.tracks.map(toQueueTrack);
  const latestTracks = latest.map(toQueueTrack);
  const featuredAlbumIds = new Set(features.albums.map((a) => a.id));
  const sortedAlbums = [
    ...albums.filter((a) => featuredAlbumIds.has(a.id)),
    ...albums.filter((a) => !featuredAlbumIds.has(a.id)),
  ];
  const isSilent = featuredTracks.length === 0 && latestTracks.length === 0 && sortedAlbums.length === 0;

  return (
    <div className="dv-listen space-y-12">
      <section className="dv-listen-hero px-5 py-10 sm:px-8 sm:py-12">
        <p className="home-hero-kicker mb-3 text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">
          {DELAY_VECTOR_LISTEN.kicker}
        </p>
        <h1 className="home-hero-title">{DELAY_VECTOR_LISTEN.title}</h1>
        <p className="mt-3 max-w-lg text-sm text-[var(--text-muted)]">{DELAY_VECTOR_LISTEN.intro}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {latestTracks.length > 0 && <PlayAllButton tracks={latestTracks} label="Play the signal log" />}
          <Link href="/search" className="btn btn-secondary dv-cta-ghost">
            Search the archive
          </Link>
        </div>
      </section>

      {isSilent ? (
        <section className="dv-empty" aria-label="No transmissions yet">
          <div className="dv-empty-inner">
            <p className="dv-empty-title">{DELAY_VECTOR_LISTEN.emptyTitle}</p>
            <p className="dv-empty-hint">{DELAY_VECTOR_LISTEN.emptyHint}</p>
            <Link href="/" className="btn btn-secondary dv-cta-ghost mt-4 inline-flex">
              Back to the surface
            </Link>
          </div>
        </section>
      ) : (
        <>
          {featuredTracks.length > 0 && (
            <section aria-labelledby="dv-listen-featured">
              <SectionHeading id="dv-listen-featured" title="Featured transmissions" />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {featuredTracks.map((t, i) => (
                  <TrackCard key={t.id} track={t} list={featuredTracks} index={i} />
                ))}
              </div>
            </section>
          )}

          {sortedAlbums.length > 0 && (
            <section aria-labelledby="dv-listen-albums">
              <SectionHeading id="dv-listen-albums" title="Transmissions" count={sortedAlbums.length} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
                {sortedAlbums.map((album) => (
                  <AlbumCard key={album.id} album={album} featured={featuredAlbumIds.has(album.id)} />
                ))}
              </div>
            </section>
          )}

          {latestTracks.length > 0 && (
            <section aria-labelledby="dv-listen-log">
              <SectionHeading id="dv-listen-log" title="Signal log" />
              <TrackList tracks={latestTracks} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function SectionHeading({ id, title, count }: { id: string; title: string; count?: number }) {
  return (
    <div className="section-heading mb-4 flex items-baseline gap-2">
      <h2 id={id} className="text-lg font-semibold tracking-tight">
        {title}
      </h2>
      {count !== undefined && count > 0 && <span className="text-xs text-[var(--text-dim)]">{count}</span>}
    </div>
  );
}
