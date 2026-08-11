/**
 * Delay Vector band-site content.
 *
 * Pure data for the delayvector band landing page and /listen route. Every
 * identity here comes from the user-supplied band list and nothing else — the
 * copy is deliberately atmospheric and suggestive, and must not invent lore or
 * biographical facts beyond these names and epithets:
 *
 *   - Rocky — the guy in the hoodie
 *   - Sasha and Stacey — the main singers
 *   - Libby — a friend of the band
 *   - JD — the silhouetted DJ
 *
 * Imagery is limited to the verified supplied files under
 * `public/brand/delayvector/` (and their optimised WebP derivatives).
 * Tests: tests/delayvector-content.test.ts.
 */

export interface DelayVectorMember {
  /** Stable key for layout/test references. */
  key: 'rocky' | 'sasha' | 'stacey' | 'libby' | 'jd';
  /** Display name line (may hold several names for a shared card). */
  names: string[];
  /** The exact user-supplied epithet — the only "fact" we state. */
  epithet: string;
  /** Cryptic one-liner. Suggestive, never biographical. */
  signal: string;
  /** Bundled local image under /brand/delayvector/. */
  image: string;
  alt: string;
}

export const DELAY_VECTOR_MEMBERS: readonly DelayVectorMember[] = [
  {
    key: 'rocky',
    names: ['Rocky'],
    epithet: 'The guy in the hoodie',
    signal: 'First through the door. Last one off the estate.',
    image: '/brand/delayvector/member-rocky.webp',
    alt: 'Hooded figure standing in the rain on a city street at night',
  },
  {
    key: 'sasha',
    names: ['Sasha'],
    epithet: 'Main singer',
    signal: 'The voice that cuts through the static and brings the room into focus.',
    image: '/brand/delayvector/member-sasha.webp',
    alt: 'Sasha, one of Delay Vector\'s main singers',
  },
  {
    key: 'stacey',
    names: ['Stacey'],
    epithet: 'Main singer',
    signal: 'The voice that turns the signal outward and keeps the night moving.',
    image: '/brand/delayvector/member-stacey.webp',
    alt: 'Stacey, one of Delay Vector\'s main singers',
  },
  {
    key: 'libby',
    names: ['Libby'],
    epithet: 'Friend of the band',
    signal: 'Close to the frequency, never asking it to belong to her.',
    image: '/brand/delayvector/member-girls.webp',
    alt: 'Libby, a friend of Delay Vector, in a hooded portrait',
  },
  {
    key: 'jd',
    names: ['JD'],
    epithet: 'The silhouetted DJ',
    signal: 'Nobody sees the face. Everybody hears the signal.',
    image: '/brand/delayvector/hero-dj.webp',
    alt: 'Silhouetted DJ in a hoodie behind the decks, lit in teal and red',
  },
];

/** Hero copy for the Delay Vector landing page. */
export const DELAY_VECTOR_HERO = {
  kicker: 'Delay Vector — pirate signal',
  title: 'The signal finds you.',
  tagline: 'A voice in the static. A silhouette behind the decks.',
} as const;

/** Short cryptic manifesto lines shown as an editorial block on the homepage. */
export const DELAY_VECTOR_MANIFESTO: readonly string[] = [
  'We do not give interviews.',
  'We do not explain the noise.',
  'The city is the instrument. The delay is the vector.',
  'If you know, you found us. If you found us, you know.',
];

/** /listen page copy — transmission language, but the actions stay obvious. */
export const DELAY_VECTOR_LISTEN = {
  kicker: 'Open channel',
  title: 'Listen',
  intro:
    'Every transmission we have released, in one place. Press play and the queue carries you through the rest.',
  emptyTitle: 'The signal is silent — for now',
  emptyHint:
    'No transmissions on this frequency yet. When the first one lands, this is where it breaks the static.',
} as const;

/** Every bundled asset path this module depends on (used by tests to verify presence). */
export function delayVectorAssetPaths(): string[] {
  return DELAY_VECTOR_MEMBERS.map((m) => m.image);
}

/* --------------------------------------------------------------------------
 * "One streak, two nights" — the dial, the block, the player, and the
 * editorial sections of the new Delay Vector homepage. Copy stays
 * atmospheric; nothing here states biographical or discography facts beyond
 * what the catalogue data itself provides.
 * ------------------------------------------------------------------------ */

/** The dial: the persistent Monday↔Saturday control. */
export const DELAY_VECTOR_DIAL = {
  label: 'The dial',
  hint: 'Drag the night between Monday and Saturday.',
  monday: 'Monday',
  saturday: 'Saturday',
  mondayCaption: 'The estate. Overcast. Sober signal.',
  saturdayCaption: 'The night. Lasers through smoke.',
  reduceFlash: 'Reduce flashing',
  reduceFlashHint: 'Stops pulsing and streak animation across the site.',
} as const;

/** Hero copy for the new landing page. No coordinates: the city stays unnamed. */
export const DELAY_VECTOR_NIGHT_HERO = {
  kicker: 'Delay Vector — one streak, two nights',
  title: 'Signal from the Midlands',
  tagline: 'A delay is a signal that repeats and decays. A vector is that signal given a direction.',
  dateline: 'THE MIDLANDS, UK · 174 BPM · TRANSMITTING AFTER DARK',
  listenCta: 'Listen',
} as const;

/** The prominent homepage music section. Required to be obvious, not cryptic. */
export const DELAY_VECTOR_PLAYER = {
  kicker: 'Open channel',
  title: 'Transmission player',
  intro:
    'Every released transmission, playable right here. Press play and the queue carries you through the rest of the signal log.',
  playAllLabel: 'Play the full transmission',
  browseCta: 'Open the full listening room',
  emptyTitle: 'The signal is silent — for now.',
  emptyHint:
    'No transmissions on this frequency yet. When the first one lands, this is where it breaks the static.',
} as const;

/** The block: the discography as labelled transmission rows — one lit floor per track. */
export const DELAY_VECTOR_BLOCK = {
  kicker: 'Discography',
  title: 'The block',
  intro:
    'Every released transmission is a lit floor of the block, labelled with its catalogue number. Press one and it plays — the queue carries the rest of the signal log.',
  unreleasedSuffix: 'STILL DARK — NOTHING TRANSMITTED YET',
  unreleasedLabel: 'Unreleased flat — nothing transmitted yet',
} as const;

/**
 * The releases shelf (issue #13): one prominent selected release with its
 * complete running order, plus the other releases visible and selectable.
 * The block stays the track-level façade; this is the album-level shelf.
 */
export const DELAY_VECTOR_RELEASES = {
  kicker: 'The catalogue',
  title: 'Releases',
  intro:
    'Every release on this frequency. The selected one is up top in full — press another sleeve and its complete running order lands in its place.',
  selectorHeading: 'Other releases on this frequency',
} as const;

/** Copy for the compact unreleased count line under the block (never a slab). */
export function delayVectorUnreleasedLine(count: number): string {
  const noun = count === 1 ? 'FLAT' : 'FLATS';
  return `${count} ${noun} ${DELAY_VECTOR_BLOCK.unreleasedSuffix}`;
}

/** Fake catalogue number in the documentary mono voice (DV—004 style). */
export function delayVectorCatalogueNo(index: number): string {
  return `DV—${String(index + 1).padStart(3, '0')}`;
}

export interface DelayVectorBlockRow<T> {
  key: string;
  index: number;
  track: T;
  catalogueNo: string;
}

export interface DelayVectorBlockListing<T> {
  /** One labelled row per released track, in signal-log order. */
  rows: DelayVectorBlockRow<T>[];
  /**
   * How many flats of the block are still unwritten (the façade minimum minus
   * the released count). Rendered as one compact caption line — never as
   * empty placeholder slabs.
   */
  unreleased: number;
}

/**
 * Build the block listing: a labelled row per released track plus a count of
 * the flats still being written (the block always reads as at least
 * `minSlots` floors tall). Pure and testable.
 */
export function buildBlockRows<T extends { id: string }>(
  tracks: readonly T[],
  minSlots = 12,
): DelayVectorBlockListing<T> {
  const rows = tracks.map((track, index) => ({
    key: `track-${track.id}`,
    index,
    track,
    catalogueNo: delayVectorCatalogueNo(index),
  }));
  return { rows, unreleased: Math.max(0, minSlots - tracks.length) };
}

/**
 * The firm: an obvious portrait card grid. Every card leads with the member's
 * real portrait image, name and epithet, plus an explicit VIEW SIGNAL action
 * that expands a panel with the cryptic signal copy. No door metaphor — the
 * portraits are the presentation.
 */
export const DELAY_VECTOR_FIRM = {
  kicker: 'The firm',
  title: 'Meet the crew',
  intro:
    'Five people behind the signal. Every card shows the face — press VIEW SIGNAL to read what the frequency says about them.',
  openLabel: 'View signal',
  closeLabel: 'Close signal',
  signalKicker: 'The signal',
};

/**
 * Rent Is The Sentence — the heavy, no-neon centre. Panels narrow as the
 * section descends (CSS handles the squeeze); each panel is one bundled image
 * and one mono line, with a prepay-meter readout counting down to zero.
 */
export const DELAY_VECTOR_RENT = {
  kicker: 'No neon past this point',
  title: 'Rent is the sentence',
  panels: [
    {
      image: '/brand/delayvector/strip-estate.webp',
      alt: 'Storm clouds over estate tower blocks, black and white',
      line: 'The tower keeps the weather off you and everything else in.',
      meter: '£8.42',
    },
    {
      image: '/brand/delayvector/strip-pirate.webp',
      alt: 'Hooded crowd in the rain on a city estate street at night',
      line: 'The meter does not care what day it is.',
      meter: '£3.17',
    },
    {
      image: '/brand/delayvector/member-rocky.webp',
      alt: 'Hooded figure standing in the rain on a city street at night',
      line: 'Every month the room gets smaller and the number gets bigger.',
      meter: '£0.00',
    },
  ],
} as const;

/** Saturday: the release after the black. Full-bleed rave image, no overlay copy. */
export const DELAY_VECTOR_SATURDAY = {
  kicker: 'The release',
  title: 'Saturday',
  image: '/brand/delayvector/strip-rave.webp',
  alt: 'Crowd silhouettes under cyan lasers in an underground rave tunnel',
  caption: 'The week was the delay. This is the signal.',
} as const;

/** Comedown: the site has to come down or it is a lie. */
export const DELAY_VECTOR_COMEDOWN = {
  kicker: 'Comedown',
  title: 'The signal comes down.',
  note: "LEAVE YOUR NUMBER. WE'LL TEXT YOU WHEN THERE'S A DATE.",
  hint: 'No forms, no feeds. The channel stays open — when there is a date, it lands here first.',
  cta: 'Back to the listening room',
} as const;

/** Every additional bundled asset the new sections reference (tested for presence). */
export function delayVectorSectionAssetPaths(): string[] {
  return [
    ...DELAY_VECTOR_RENT.panels.map((p) => p.image),
    DELAY_VECTOR_SATURDAY.image,
  ];
}
