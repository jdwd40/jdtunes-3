import Link from 'next/link';
import { Images, ListMusic, Music4, Sparkles } from 'lucide-react';
import type { BrowseAlbum, HomepageData } from '@/lib/catalogue';
import { toQueueTrack } from '@/lib/catalogue';
import { KLUV_GALLERY_IMAGES, KLUV_HOME } from '@/lib/kluv';
import type { Site, TrackWithArtists } from '@/lib/types';
import { TrackList } from '@/components/TrackList';
import { Discography } from '@/components/Discography';
import { PlayAllButton } from '@/components/TrackActions';
import { KLuvGallery } from '@/components/KLuvGallery';

/**
 * K-LUV home — glamorous, polished, music-first. Rendered by app/page.tsx
 * only when the active site slug is `kluv`; all styling hooks are scoped
 * under [data-site='kluv'] in globals.css so Freqdom and Delay Vector are
 * untouched.
 *
 * Architecture (top → bottom): hero with catalogue/gallery stats → LISTEN
 * NOW (the explicit music section — PlayAll + real queue tracks, honest
 * empty state) → PHOTO GALLERY (all 51 manifest images, client lightbox) →
 * ALBUMS. The global fixed PlayerBar stays untouched in the root layout and
 * the page content keeps its pb-32 clearance.
 */
export function KLuvHome({
  site,
  features,
  albums,
  latest,
  defaultAlbumId,
}: {
  site: Site;
  features: HomepageData;
  albums: BrowseAlbum[];
  latest: TrackWithArtists[];
  /** Admin-selected featured album (issue #14): the discography's default selection. */
  defaultAlbumId?: string;
}) {
  const hero = {
    kicker: site.theme_config.hero_kicker || KLUV_HOME.hero.kicker,
    title: site.theme_config.hero_title || KLUV_HOME.hero.title,
    subtitle: site.theme_config.hero_subtitle || KLUV_HOME.hero.subtitle,
  };

  const featuredTracks = features.tracks.map(toQueueTrack);
  const latestTracks = latest.map(toQueueTrack);
  // Featured tracks lead the listen section; without them the latest drops
  // keep the player useful. Either way the section uses real catalogue data.
  const playerTracks = featuredTracks.length > 0 ? featuredTracks : latestTracks;

  const featuredAlbumIds = new Set(features.albums.map((a) => a.id));
  const sortedAlbums = [
    ...albums.filter((a) => featuredAlbumIds.has(a.id)),
    ...albums.filter((a) => !featuredAlbumIds.has(a.id)),
  ];

  const trackCount = sortedAlbums.reduce((sum, a) => sum + a.trackCount, 0);

  return (
    <div className="kluv-home space-y-14">
      {/* HERO — the K-LUV marquee: rose glow, sparkle mark, stat chips. */}
      <section className="home-hero kluv-hero px-5 py-10 sm:px-8 sm:py-14" aria-labelledby="kluv-hero-title">
        <p className="home-hero-kicker kluv-hero-kicker mb-3 text-xs font-medium uppercase tracking-[0.3em]">
          <Sparkles size={13} aria-hidden="true" /> {hero.kicker}
        </p>
        <h1 id="kluv-hero-title" className="home-hero-title kluv-hero-title">
          {hero.title}
        </h1>
        <p className="home-hero-subtitle mt-3 max-w-md text-sm text-[var(--text-muted)]">
          {hero.subtitle}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a href="#kluv-listen" className="btn btn-primary kluv-cta">
            <Music4 size={16} aria-hidden="true" />
            {KLUV_HOME.hero.listenCta}
          </a>
          <a href="#kluv-gallery" className="btn btn-secondary kluv-cta-ghost">
            <Images size={16} aria-hidden="true" />
            {KLUV_HOME.hero.galleryCta}
          </a>
        </div>
        <dl className="kluv-hero-stats mt-8 flex flex-wrap gap-x-8 gap-y-3">
          <div className="kluv-hero-stat">
            <dt>Albums</dt>
            <dd>{sortedAlbums.length}</dd>
          </div>
          <div className="kluv-hero-stat">
            <dt>Tracks</dt>
            <dd>{trackCount}</dd>
          </div>
          <div className="kluv-hero-stat">
            <dt>Photos</dt>
            <dd>{KLUV_GALLERY_IMAGES.length}</dd>
          </div>
        </dl>
      </section>

      {/* LISTEN NOW — the explicit music section: PlayAll + queue tracks,
          still useful (and honest) with an empty catalogue. */}
      <section id="kluv-listen" className="kluv-listen scroll-mt-24" aria-labelledby="kluv-listen-heading">
        <p className="kluv-section-kicker">{KLUV_HOME.listen.kicker}</p>
        <div className="section-heading mb-1 flex items-baseline gap-2">
          <h2 id="kluv-listen-heading" className="text-lg font-semibold tracking-tight">
            {KLUV_HOME.listen.title}
          </h2>
        </div>
        {playerTracks.length === 0 ? (
          <div className="kluv-empty" aria-label="No tracks yet">
            <div className="kluv-empty-inner">
              <ListMusic size={28} aria-hidden="true" className="kluv-empty-icon" />
              <p className="kluv-empty-title">{KLUV_HOME.listen.emptyTitle}</p>
              <p className="kluv-empty-hint">{KLUV_HOME.listen.emptyHint}</p>
              <Link href="/search" className="btn btn-secondary kluv-cta-ghost mt-4 inline-flex">
                {KLUV_HOME.listen.browseCta}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-4 max-w-lg text-sm text-[var(--text-muted)]">{KLUV_HOME.listen.intro}</p>
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <PlayAllButton tracks={playerTracks} label={KLUV_HOME.listen.playAllLabel} />
              <Link href="/listen" className="btn btn-secondary kluv-cta-ghost">
                {KLUV_HOME.listen.browseCta}
              </Link>
            </div>
            <TrackList tracks={playerTracks} />
          </>
        )}
      </section>

      {/* PHOTO GALLERY — every image from the K-Luv/Images Drive folder. */}
      <section id="kluv-gallery" className="kluv-gallery scroll-mt-24" aria-labelledby="kluv-gallery-heading">
        <p className="kluv-section-kicker">{KLUV_HOME.gallery.kicker}</p>
        <div className="section-heading mb-1 flex items-baseline gap-2">
          <h2 id="kluv-gallery-heading" className="text-lg font-semibold tracking-tight">
            {KLUV_HOME.gallery.title}
          </h2>
          <span className="text-xs text-[var(--text-dim)]">
            {KLUV_HOME.gallery.countLabel(KLUV_GALLERY_IMAGES.length)}
          </span>
        </div>
        <p className="mb-4 max-w-lg text-sm text-[var(--text-muted)]">{KLUV_HOME.gallery.intro}</p>
        <KLuvGallery images={KLUV_GALLERY_IMAGES} />
      </section>

      {/* ALBUMS — the record shelf. */}
      <section id="kluv-albums" className="kluv-albums scroll-mt-24" aria-labelledby="kluv-albums-heading">
        <p className="kluv-section-kicker">{KLUV_HOME.albums.kicker}</p>
        <div className="section-heading mb-4 flex items-baseline gap-2">
          <h2 id="kluv-albums-heading" className="text-lg font-semibold tracking-tight">
            {KLUV_HOME.albums.title}
          </h2>
          {sortedAlbums.length > 0 && (
            <span className="text-xs text-[var(--text-dim)]">{sortedAlbums.length}</span>
          )}
        </div>
        {sortedAlbums.length === 0 ? (
          <div className="kluv-empty" aria-label="No albums yet">
            <div className="kluv-empty-inner">
              <Music4 size={28} aria-hidden="true" className="kluv-empty-icon" />
              <p className="kluv-empty-title">{KLUV_HOME.albums.emptyTitle}</p>
              <p className="kluv-empty-hint">{KLUV_HOME.albums.emptyHint}</p>
            </div>
          </div>
        ) : (
          <Discography
            albums={sortedAlbums}
            featuredIds={featuredAlbumIds}
            defaultAlbumId={defaultAlbumId}
            className="kluv-discography"
            selectorHeading={KLUV_HOME.albums.selectorHeading}
          />
        )}
      </section>
    </div>
  );
}
