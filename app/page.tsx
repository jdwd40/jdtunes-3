import Link from 'next/link';
import { getAlbumsForBrowse, getHomepageFeatures, getLatestTracks, toQueueTrack } from '@/lib/catalogue';
import { getFeaturedAlbumId } from '@/lib/content-admin';
import { getPublicImageUrl } from '@/lib/storage';
import { getActiveSite } from '@/lib/site';
import { requireDelayVectorPageUser } from '@/lib/delayvector-guard';
import { TrackCard, EmptyState } from '@/components/TrackCard';
import { TrackList } from '@/components/TrackList';
import { Discography } from '@/components/Discography';
import { DelayVectorHome } from '@/components/DelayVectorHome';
import { KLuvHome } from '@/components/KLuvHome';

export const dynamic = 'force-dynamic';

/** Fallback hero copy, derived from the active site so non-Freqdom sites brand correctly. */
function defaultHero(siteName: string) {
  return {
    kicker: `${siteName} Player`,
    title: `Original music, straight from ${siteName}.`,
    subtitle: `Albums, tracks and curated playlists — streamed straight from the ${siteName} library.`,
  };
}

export default async function HomePage() {
  // DelayVector is behind authentication; no-op for Freqdom/K-LUV.
  await requireDelayVectorPageUser();
  const site = await getActiveSite();
  // The featured album is the admin-selected discography lead (issue #14);
  // every homepage passes it to Discography as the default selection.
  const [features, albums, latest, featuredAlbumId] = await Promise.all([
    getHomepageFeatures(site.id),
    getAlbumsForBrowse(site.id),
    getLatestTracks(site.id, 8),
    getFeaturedAlbumId(site.id),
  ]);
  const fallback = defaultHero(site.name);

  // Delay Vector gets the band landing page; every other site keeps the
  // standard catalogue homepage below.
  if (site.slug === 'delayvector') {
    return <DelayVectorHome features={features} albums={albums} latest={latest} defaultAlbumId={featuredAlbumId ?? undefined} />;
  }

  // K-LUV gets the glamorous music-first home (gallery + listen section);
  // every other site keeps the standard catalogue homepage below.
  if (site.slug === 'kluv') {
    return <KLuvHome site={site} features={features} albums={albums} latest={latest} defaultAlbumId={featuredAlbumId ?? undefined} />;
  }

  const hero = {
    kicker: site.theme_config.hero_kicker || fallback.kicker,
    title: site.theme_config.hero_title || fallback.title,
    subtitle: site.theme_config.hero_subtitle || fallback.subtitle,
  };

  const featuredTracks = features.tracks.map(toQueueTrack);
  const latestTracks = latest.map(toQueueTrack);
  const featuredAlbumIds = new Set(features.albums.map((a) => a.id));
  // Featured albums lead the browse grid; everything else keeps its admin order.
  const sortedAlbums = [
    ...albums.filter((a) => featuredAlbumIds.has(a.id)),
    ...albums.filter((a) => !featuredAlbumIds.has(a.id)),
  ];

  return (
    <div className="space-y-12">
      <section className="home-hero rounded-2xl border border-[var(--border)] bg-gradient-to-br from-[var(--bg-elev)] to-[var(--bg)] px-5 py-8 sm:px-8 sm:py-10">
        <p className="home-hero-kicker mb-2 text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">
          {hero.kicker}
        </p>
        <h1 className="home-hero-title text-3xl font-bold tracking-tight sm:text-4xl">{hero.title}</h1>
        <p className="home-hero-subtitle mt-2 max-w-xl text-sm text-[var(--text-muted)]">{hero.subtitle}</p>
      </section>

      {featuredTracks.length > 0 && (
        <section>
          <SectionHeading title="Featured tracks" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {featuredTracks.map((t, i) => (
              <TrackCard key={t.id} track={t} list={featuredTracks} index={i} />
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionHeading title="Albums" count={sortedAlbums.length} />
        {sortedAlbums.length === 0 ? (
          <EmptyState title="No albums yet" hint="Albums appear here as soon as they are published." />
        ) : (
          <Discography albums={sortedAlbums} featuredIds={featuredAlbumIds} defaultAlbumId={featuredAlbumId ?? undefined} />
        )}
      </section>

      {features.artists.length > 0 && (
        <section>
          <SectionHeading title="Featured artists" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {features.artists.map((a) => (
              <Link
                key={a.id}
                href={`/artist/${a.slug}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elev)] p-3 text-center transition hover:-translate-y-0.5 hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]"
              >
                <div className="mx-auto mb-2 aspect-square w-2/3 overflow-hidden rounded-full bg-[var(--surface)]">
                  {a.image_path && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={getPublicImageUrl(a.image_path) || ''}
                      alt={a.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  )}
                </div>
                <span className="truncate text-sm font-medium">{a.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {features.playlists.length > 0 && (
        <section>
          <SectionHeading title="Featured playlists" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {features.playlists.map((p) => (
              <Link
                key={p.id}
                href={`/playlist/${p.slug}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-elev)] p-3 transition hover:-translate-y-0.5 hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]"
              >
                <div className="mb-2 flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-[var(--surface)] text-3xl text-[var(--text-dim)]">
                  {p.cover_path ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={getPublicImageUrl(p.cover_path) || ''}
                      alt={p.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    '≡'
                  )}
                </div>
                <span className="truncate text-sm font-medium">{p.title}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {latestTracks.length > 0 && (
        <section>
          <SectionHeading title="Latest tracks" />
          <TrackList tracks={latestTracks} />
        </section>
      )}

      {sortedAlbums.length === 0 && latestTracks.length === 0 && featuredTracks.length === 0 && (
        <EmptyState title="The library is empty" hint="Once the first tracks are published they will appear here." />
      )}
    </div>
  );
}

function SectionHeading({ title, count }: { title: string; count?: number }) {
  return (
    <div className="section-heading mb-4 flex items-baseline gap-2">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {count !== undefined && count > 0 && <span className="text-xs text-[var(--text-dim)]">{count}</span>}
    </div>
  );
}
