import Link from 'next/link';
import type { BrowseAlbum, HomepageData } from '@/lib/catalogue';
import { toQueueTrack } from '@/lib/catalogue';
import {
  DELAY_VECTOR_HERO,
  DELAY_VECTOR_MANIFESTO,
  DELAY_VECTOR_MEMBERS,
} from '@/lib/delayvector';
import type { TrackWithArtists } from '@/lib/types';
import { TrackCard } from '@/components/TrackCard';
import { TrackList } from '@/components/TrackList';

/**
 * Delay Vector band landing page — rendered by app/page.tsx only when the
 * active site slug is `delayvector`. All styling hooks are scoped under
 * [data-site='delayvector'] in globals.css, so Freqdom and K-LUV are untouched.
 */
export function DelayVectorHome({
  features,
  latest,
}: {
  features: HomepageData;
  albums: BrowseAlbum[];
  latest: TrackWithArtists[];
}) {
  const featuredTracks = features.tracks.map(toQueueTrack);
  const latestTracks = latest.map(toQueueTrack).slice(0, 5);
  const isSilent = featuredTracks.length === 0 && latestTracks.length === 0;

  return (
    <div className="dv-home space-y-12">
      {/* Editorial hero: copy over the verified DJ scene photo (CSS layer stack). */}
      <section className="home-hero dv-hero px-5 py-10 sm:px-8 sm:py-14">
        <p className="home-hero-kicker mb-3 text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">
          {DELAY_VECTOR_HERO.kicker}
        </p>
        <h1 className="home-hero-title">{DELAY_VECTOR_HERO.title}</h1>
        <p className="home-hero-subtitle mt-3 max-w-md text-sm text-[var(--text-muted)]">
          {DELAY_VECTOR_HERO.tagline}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href="/listen" className="btn btn-primary dv-cta">
            Enter the transmission
          </Link>
          <Link href="/search" className="btn btn-secondary dv-cta-ghost">
            Search the archive
          </Link>
        </div>
      </section>

      {/* Cryptic manifesto — suggestive, never explanatory. */}
      <section aria-label="Manifesto" className="dv-manifesto">
        {DELAY_VECTOR_MANIFESTO.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>

      <DelayVectorVisualStrip />

      {/* The people behind the signal — only the supplied identities. */}
      <section aria-labelledby="dv-members-heading">
        <div className="section-heading mb-1 flex items-baseline gap-2">
          <h2 id="dv-members-heading" className="text-lg font-semibold tracking-tight">
            The people behind the signal
          </h2>
        </div>
        <p className="dv-members-intro mb-4 text-sm text-[var(--text-dim)]">
          Names travel further than faces.
        </p>
        <div className="dv-members">
          {DELAY_VECTOR_MEMBERS.map((member) => (
            <figure key={member.key} className="dv-member-card">
              <div className="dv-member-image">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={member.image} alt={member.alt} width={640} height={800} loading="lazy" decoding="async" />
              </div>
              <figcaption className="dv-member-caption">
                <span className="dv-member-names">{member.names.join(' · ')}</span>
                <span className="dv-member-epithet">{member.epithet}</span>
                <span className="dv-member-signal">{member.signal}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Route into listening: teaser of the catalogue, then a hard CTA. */}
      {featuredTracks.length > 0 && (
        <section aria-labelledby="dv-featured-heading">
          <div className="section-heading mb-4 flex items-baseline gap-2">
            <h2 id="dv-featured-heading" className="text-lg font-semibold tracking-tight">
              Featured transmissions
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {featuredTracks.map((t, i) => (
              <TrackCard key={t.id} track={t} list={featuredTracks} index={i} />
            ))}
          </div>
        </section>
      )}

      {latestTracks.length > 0 && (
        <section aria-labelledby="dv-latest-heading">
          <div className="section-heading mb-4 flex items-baseline gap-2">
            <h2 id="dv-latest-heading" className="text-lg font-semibold tracking-tight">
              Latest from the signal log
            </h2>
          </div>
          <TrackList tracks={latestTracks} />
        </section>
      )}

      {isSilent && (
        <section className="dv-empty" aria-label="No transmissions yet">
          <div className="dv-empty-inner">
            <p className="dv-empty-title">The signal is silent — for now.</p>
            <p className="dv-empty-hint">
              The first transmission is still on its way up from the basement. When it lands, it
              lands here.
            </p>
          </div>
        </section>
      )}

      <section className="dv-listen-cta" aria-label="Listen to Delay Vector">
        <p className="dv-listen-cta-kicker">{'//'} Open channel</p>
        <p className="dv-listen-cta-title">Everything we have transmitted lives behind one door.</p>
        <Link href="/listen" className="btn btn-primary dv-cta">
          Listen to Delay Vector
        </Link>
      </section>
    </div>
  );
}

/**
 * Editorial strip of verified Delay Vector scene photography. Local bundled
 * WebP derivatives (see `public/brand/delayvector/`, optimised from the
 * supplied rasters in `source/`); styled only under [data-site='delayvector'].
 */
const DELAY_VECTOR_STRIP = [
  {
    src: '/brand/delayvector/strip-rave.webp',
    alt: 'Crowd silhouettes under cyan lasers in an underground rave tunnel',
    caption: 'Tunnel signal',
  },
  {
    src: '/brand/delayvector/strip-pirate.webp',
    alt: 'Hooded crowd in the rain on a city estate street at night',
    caption: 'Pirate radio',
  },
  {
    src: '/brand/delayvector/strip-estate.webp',
    alt: 'Storm clouds over estate tower blocks, black and white',
    caption: 'Estate clouds',
  },
] as const;

function DelayVectorVisualStrip() {
  return (
    <section aria-label="Delay Vector scene photography">
      <div className="dv-visual-strip">
        {DELAY_VECTOR_STRIP.map((shot) => (
          <figure key={shot.src} className="dv-visual-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.src} alt={shot.alt} width={960} height={538} loading="lazy" decoding="async" />
            <figcaption>{shot.caption}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
