import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  DELAY_VECTOR_HERO,
  DELAY_VECTOR_LISTEN,
  DELAY_VECTOR_MANIFESTO,
  DELAY_VECTOR_MEMBERS,
  delayVectorAssetPaths,
} from '@/lib/delayvector';

/**
 * Delay Vector band content is deliberately constrained: only the identities
 * the user supplied (Rocky, Sasha, Stacey, Libby, JD) may appear, every image
 * must be a bundled local asset under public/brand/delayvector/, and the copy
 * must stay non-empty so the landing page never renders a hollow section.
 */
describe('Delay Vector members', () => {
  it('covers exactly the supplied identities, in display order', () => {
    expect(DELAY_VECTOR_MEMBERS.map((m) => m.key)).toEqual(['rocky', 'sasha', 'stacey', 'libby', 'jd']);
    expect(DELAY_VECTOR_MEMBERS[0].names).toEqual(['Rocky']);
    expect(DELAY_VECTOR_MEMBERS[1].names).toEqual(['Sasha']);
    expect(DELAY_VECTOR_MEMBERS[2].names).toEqual(['Stacey']);
    expect(DELAY_VECTOR_MEMBERS[3].names).toEqual(['Libby']);
    expect(DELAY_VECTOR_MEMBERS[4].names).toEqual(['JD']);
  });

  it('keeps the user-supplied epithets', () => {
    const epithets = DELAY_VECTOR_MEMBERS.map((m) => m.epithet.toLowerCase());
    expect(epithets).toEqual([
      'the guy in the hoodie',
      'main singer',
      'main singer',
      'friend of the band',
      'the silhouetted dj',
    ]);
  });

  it('gives every member alt text and a non-empty cryptic line', () => {
    for (const m of DELAY_VECTOR_MEMBERS) {
      expect(m.alt.trim().length).toBeGreaterThan(0);
      expect(m.signal.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Delay Vector copy', () => {
  it('has hero, manifesto and listen copy so no section renders empty', () => {
    expect(DELAY_VECTOR_HERO.title.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_HERO.tagline.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_MANIFESTO.length).toBeGreaterThanOrEqual(3);
    for (const line of DELAY_VECTOR_MANIFESTO) {
      expect(line.trim().length).toBeGreaterThan(0);
    }
    expect(DELAY_VECTOR_LISTEN.title).toBe('Listen');
    expect(DELAY_VECTOR_LISTEN.emptyTitle.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_LISTEN.emptyHint.trim().length).toBeGreaterThan(0);
  });
});

describe('Delay Vector member imagery', () => {
  it.each(delayVectorAssetPaths())('%s is a bundled local delayvector asset', (src) => {
    expect(src.startsWith('/brand/delayvector/')).toBe(true);
    const abs = join(process.cwd(), 'public', src);
    expect(existsSync(abs), `${src} is missing from public/`).toBe(true);
    const kb = statSync(abs).size / 1024;
    expect(kb, `${src} looks empty or truncated`).toBeGreaterThan(10);
    expect(kb, `${src} is too heavy — re-encode the derivative`).toBeLessThan(400);
  });
});
