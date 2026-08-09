/**
 * Delay Vector band-site content.
 *
 * Pure data for the delayvector band landing page and /listen route. Every
 * identity here comes from the user-supplied band list and nothing else — the
 * copy is deliberately atmospheric and suggestive, and must not invent lore or
 * biographical facts beyond these names and epithets:
 *
 *   - Rocky — the guy in the hoodie
 *   - Sasha, Libby, Stacey — the girls
 *   - JD — the silhouetted DJ
 *
 * Imagery is limited to the verified supplied files under
 * `public/brand/delayvector/` (and their optimised WebP derivatives).
 * Tests: tests/delayvector-content.test.ts.
 */

export interface DelayVectorMember {
  /** Stable key for layout/test references. */
  key: 'rocky' | 'girls' | 'jd';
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
    key: 'girls',
    names: ['Sasha', 'Libby', 'Stacey'],
    epithet: 'The girls',
    signal: 'Three voices. One frequency. You will not catch all of them.',
    image: '/brand/delayvector/member-girls.webp',
    alt: 'Close portrait of a hooded singer, hand raised to her mouth',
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
