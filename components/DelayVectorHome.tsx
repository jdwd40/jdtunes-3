import Link from 'next/link';
import type { BrowseAlbum, HomepageData } from '@/lib/catalogue';
import { toQueueTrack } from '@/lib/catalogue';
import {
  DELAY_VECTOR_BLOCK,
  DELAY_VECTOR_COMEDOWN,
  DELAY_VECTOR_FIRM,
  DELAY_VECTOR_MANIFESTO,
  DELAY_VECTOR_NIGHT_HERO,
  DELAY_VECTOR_PLAYER,
  DELAY_VECTOR_RELEASES,
  DELAY_VECTOR_RENT,
  DELAY_VECTOR_SATURDAY,
} from '@/lib/delayvector';
import type { TrackWithArtists } from '@/lib/types';
import { TrackList } from '@/components/TrackList';
import { Discography } from '@/components/Discography';
import { PlayAllButton } from '@/components/TrackActions';
import { DelayVectorBlock } from '@/components/DelayVectorBlock';
import { DelayVectorFirm } from '@/components/DelayVectorFirm';

/**
 * Delay Vector band landing page — "one streak, two nights". Rendered by
 * app/page.tsx only when the active site slug is `delayvector`. All styling
 * hooks are scoped under [data-site='delayvector'] in globals.css, so Freqdom
 * and K-LUV are untouched.
 *
 * Architecture (top → bottom): signal hero → TRANSMISSION PLAYER (the music
 * section, real catalogue data) → manifesto → THE BLOCK (track-level façade)
 * → RELEASES (the album discography shelf) → THE FIRM (meet-the-crew portrait
 * card grid) → RENT IS THE SENTENCE (no neon) → SATURDAY (full-bleed release)
 * → COMEDOWN. The Monday/Saturday dial and the first-visit signal lock live
 * in the root layout.
 */
export function DelayVectorHome({
  features,
  albums,
  latest,
  defaultAlbumId,
}: {
  features: HomepageData;
  albums: BrowseAlbum[];
  latest: TrackWithArtists[];
  /** Admin-selected featured album (issue #14): the releases shelf's default selection. */
  defaultAlbumId?: string;
}) {
  const featuredTracks = features.tracks.map(toQueueTrack);
  const latestTracks = latest.map(toQueueTrack);
  // The transmission player leads with featured transmissions; without any it
  // falls back to the raw signal log so the section still plays music.
  const playerTracks = featuredTracks.length > 0 ? featuredTracks : latestTracks;

  // Featured releases lead the shelf; the rest keep their admin order.
  const featuredAlbumIds = new Set(features.albums.map((a) => a.id));
  const sortedAlbums = [
    ...albums.filter((a) => featuredAlbumIds.has(a.id)),
    ...albums.filter((a) => !featuredAlbumIds.has(a.id)),
  ];

  return (
    <div className="dv-home space-y-12">
      {/* HERO — signal from the Midlands. Ghost-layered headline, mono dateline. */}
      <section className="home-hero dv-hero dv-night-hero px-5 py-10 sm:px-8 sm:py-14" aria-labelledby="dv-hero-title">
        <p className="home-hero-kicker mb-3 text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">
          {DELAY_VECTOR_NIGHT_HERO.kicker}
        </p>
        <h1 id="dv-hero-title" className="home-hero-title dv-ghost" data-text={DELAY_VECTOR_NIGHT_HERO.title}>
          {DELAY_VECTOR_NIGHT_HERO.title}
        </h1>
        <p className="home-hero-subtitle mt-3 max-w-md text-sm text-[var(--text-muted)]">
          {DELAY_VECTOR_NIGHT_HERO.tagline}
        </p>
        <p className="dv-dateline mt-4">{DELAY_VECTOR_NIGHT_HERO.dateline}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href="/listen" className="dv-listen-go">
            <span className="dv-listen-go-lamp" aria-hidden="true" />
            {DELAY_VECTOR_NIGHT_HERO.listenCta}
          </Link>
          <Link href="/search" className="btn btn-secondary dv-cta-ghost">
            Search the archive
          </Link>
        </div>
      </section>

      {/* TRANSMISSION PLAYER — the required music section: obvious, playable,
          real catalogue data, with an honest empty state. */}
      <section className="dv-player" aria-labelledby="dv-player-heading">
        <p className="dv-section-kicker">{'//'} {DELAY_VECTOR_PLAYER.kicker}</p>
        <div className="section-heading mb-1 flex items-baseline gap-2">
          <h2 id="dv-player-heading" className="text-lg font-semibold tracking-tight">
            {DELAY_VECTOR_PLAYER.title}
          </h2>
        </div>
        {playerTracks.length === 0 ? (
          <div className="dv-empty" aria-label="No transmissions yet">
            <div className="dv-empty-inner">
              <p className="dv-empty-title">{DELAY_VECTOR_PLAYER.emptyTitle}</p>
              <p className="dv-empty-hint">{DELAY_VECTOR_PLAYER.emptyHint}</p>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-4 max-w-lg text-sm text-[var(--text-muted)]">{DELAY_VECTOR_PLAYER.intro}</p>
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <PlayAllButton tracks={playerTracks} label={DELAY_VECTOR_PLAYER.playAllLabel} />
              <Link href="/listen" className="btn btn-secondary dv-cta-ghost">
                {DELAY_VECTOR_PLAYER.browseCta}
              </Link>
            </div>
            <TrackList tracks={playerTracks} />
          </>
        )}
      </section>

      {/* Manifesto — cryptic editorial interlude. */}
      <section aria-label="Manifesto" className="dv-manifesto">
        {DELAY_VECTOR_MANIFESTO.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>

      {/* THE BLOCK — discography as a tower façade (client: plays tracks). */}
      {latestTracks.length > 0 && (
        <section aria-labelledby="dv-block-heading">
          <p className="dv-section-kicker">{'//'} {DELAY_VECTOR_BLOCK.kicker}</p>
          <div className="section-heading mb-1 flex items-baseline gap-2">
            <h2 id="dv-block-heading" className="text-lg font-semibold tracking-tight">
              {DELAY_VECTOR_BLOCK.title}
            </h2>
          </div>
          <p className="mb-4 max-w-lg text-sm text-[var(--text-muted)]">{DELAY_VECTOR_BLOCK.intro}</p>
          <DelayVectorBlock tracks={latestTracks} />
        </section>
      )}

      {/* RELEASES — the album-level discography shelf (issue #13): one
          prominent selected release with its complete running order, the
          other releases visible and selectable below. */}
      {sortedAlbums.length > 0 && (
        <section aria-labelledby="dv-releases-heading">
          <p className="dv-section-kicker">{'//'} {DELAY_VECTOR_RELEASES.kicker}</p>
          <div className="section-heading mb-1 flex items-baseline gap-2">
            <h2 id="dv-releases-heading" className="text-lg font-semibold tracking-tight">
              {DELAY_VECTOR_RELEASES.title}
            </h2>
            <span className="text-xs text-[var(--text-dim)]">{sortedAlbums.length}</span>
          </div>
          <p className="mb-4 max-w-lg text-sm text-[var(--text-muted)]">{DELAY_VECTOR_RELEASES.intro}</p>
          <Discography
            albums={sortedAlbums}
            featuredIds={featuredAlbumIds}
            defaultAlbumId={defaultAlbumId}
            className="dv-discography"
            selectorHeading={DELAY_VECTOR_RELEASES.selectorHeading}
          />
        </section>
      )}

      {/* THE FIRM — meet-the-crew portrait card grid (client: aria-expanded cards). */}
      <section aria-labelledby="dv-firm-heading">
        <p className="dv-section-kicker">{'//'} {DELAY_VECTOR_FIRM.kicker}</p>
        <div className="section-heading mb-1 flex items-baseline gap-2">
          <h2 id="dv-firm-heading" className="text-lg font-semibold tracking-tight">
            {DELAY_VECTOR_FIRM.title}
          </h2>
        </div>
        <p className="mb-4 max-w-lg text-sm text-[var(--text-muted)]">{DELAY_VECTOR_FIRM.intro}</p>
        <DelayVectorFirm />
      </section>

      {/* RENT IS THE SENTENCE — the heavy centre. No neon in this section. */}
      <section className="dv-rent" aria-labelledby="dv-rent-heading">
        <p className="dv-rent-kicker">{'//'} {DELAY_VECTOR_RENT.kicker}</p>
        <h2 id="dv-rent-heading" className="dv-rent-title">
          {DELAY_VECTOR_RENT.title}
        </h2>
        <div className="dv-rent-panels">
          {DELAY_VECTOR_RENT.panels.map((panel) => (
            <figure key={panel.image} className="dv-rent-panel">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={panel.image} alt={panel.alt} width={960} height={538} loading="lazy" decoding="async" />
              <figcaption>
                <span className="dv-rent-line">{panel.line}</span>
                <span className="dv-rent-meter">METER {panel.meter}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* SATURDAY — the release. Full-bleed, no overlay copy on the image. */}
      <section className="dv-saturday" aria-labelledby="dv-saturday-heading">
        <p className="dv-section-kicker">{'//'} {DELAY_VECTOR_SATURDAY.kicker}</p>
        <div className="section-heading mb-4 flex items-baseline gap-2">
          <h2 id="dv-saturday-heading" className="text-lg font-semibold tracking-tight">
            {DELAY_VECTOR_SATURDAY.title}
          </h2>
        </div>
        <figure className="dv-saturday-figure">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={DELAY_VECTOR_SATURDAY.image}
            alt={DELAY_VECTOR_SATURDAY.alt}
            width={1600}
            height={900}
            loading="lazy"
            decoding="async"
          />
        </figure>
        <p className="dv-saturday-caption">{DELAY_VECTOR_SATURDAY.caption}</p>
      </section>

      {/* COMEDOWN — the site has to come down or it is a lie. */}
      <section className="dv-comedown" aria-labelledby="dv-comedown-heading">
        <p className="dv-section-kicker">{'//'} {DELAY_VECTOR_COMEDOWN.kicker}</p>
        <h2 id="dv-comedown-heading" className="dv-comedown-title">
          {DELAY_VECTOR_COMEDOWN.title}
        </h2>
        <p className="dv-comedown-note">{DELAY_VECTOR_COMEDOWN.note}</p>
        <p className="dv-comedown-hint">{DELAY_VECTOR_COMEDOWN.hint}</p>
        <Link href="/listen" className="btn btn-secondary dv-cta-ghost mt-4 inline-flex">
          {DELAY_VECTOR_COMEDOWN.cta}
        </Link>
      </section>
    </div>
  );
}
