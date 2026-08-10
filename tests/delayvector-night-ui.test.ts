import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildBlockRows,
  delayVectorCatalogueNo,
  delayVectorUnreleasedLine,
  DELAY_VECTOR_BLOCK,
  DELAY_VECTOR_COMEDOWN,
  DELAY_VECTOR_DIAL,
  DELAY_VECTOR_FIRM,
  DELAY_VECTOR_NIGHT_HERO,
  DELAY_VECTOR_PLAYER,
  DELAY_VECTOR_RENT,
  DELAY_VECTOR_SATURDAY,
  delayVectorSectionAssetPaths,
} from '@/lib/delayvector';

/**
 * The new Delay Vector homepage sections: copy must stay non-empty (no hollow
 * sections), the transmission player label must stay obvious, and every image
 * the editorial sections reference must be a bundled local asset.
 */
describe('Delay Vector night-ui copy', () => {
  it('has hero, player, block, firm, rent, saturday and comedown copy', () => {
    expect(DELAY_VECTOR_NIGHT_HERO.title.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_NIGHT_HERO.dateline.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_BLOCK.intro.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_FIRM.intro.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_SATURDAY.caption.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_COMEDOWN.note.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_DIAL.monday).toBe('Monday');
    expect(DELAY_VECTOR_DIAL.saturday).toBe('Saturday');
  });

  it('keeps the music section explicitly labelled as a player', () => {
    expect(DELAY_VECTOR_PLAYER.title).toBe('Transmission player');
    expect(DELAY_VECTOR_PLAYER.playAllLabel.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_PLAYER.emptyTitle.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_PLAYER.emptyHint.trim().length).toBeGreaterThan(0);
  });

  it('gives every rent panel an image, alt text, one line and a meter reading', () => {
    expect(DELAY_VECTOR_RENT.panels.length).toBeGreaterThanOrEqual(3);
    for (const panel of DELAY_VECTOR_RENT.panels) {
      expect(panel.image.startsWith('/brand/delayvector/')).toBe(true);
      expect(panel.alt.trim().length).toBeGreaterThan(0);
      expect(panel.line.trim().length).toBeGreaterThan(0);
      expect(panel.meter.startsWith('£')).toBe(true);
    }
    // The meter counts down to zero across the section.
    const last = DELAY_VECTOR_RENT.panels[DELAY_VECTOR_RENT.panels.length - 1];
    expect(last.meter).toBe('£0.00');
  });

  it('gives the firm obvious open/close action labels — no door language', () => {
    expect(DELAY_VECTOR_FIRM.openLabel.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_FIRM.closeLabel.trim().length).toBeGreaterThan(0);
    expect(DELAY_VECTOR_FIRM.openLabel).not.toBe(DELAY_VECTOR_FIRM.closeLabel);
    expect(DELAY_VECTOR_FIRM.openLabel.toLowerCase()).not.toContain('door');
    expect(DELAY_VECTOR_FIRM.closeLabel.toLowerCase()).not.toContain('door');
    expect(DELAY_VECTOR_FIRM.intro.toLowerCase()).not.toContain('door');
  });
});

describe('Delay Vector section imagery', () => {
  it.each(delayVectorSectionAssetPaths())('%s is a bundled local delayvector asset', (src) => {
    expect(src.startsWith('/brand/delayvector/')).toBe(true);
    const abs = join(process.cwd(), 'public', src);
    expect(existsSync(abs), `${src} is missing from public/`).toBe(true);
    const kb = statSync(abs).size / 1024;
    expect(kb, `${src} looks empty or truncated`).toBeGreaterThan(10);
    expect(kb, `${src} is too heavy — re-encode the derivative`).toBeLessThan(400);
  });
});

describe('catalogue numbers', () => {
  it('formats the documentary mono voice (DV—004 style)', () => {
    expect(delayVectorCatalogueNo(0)).toBe('DV—001');
    expect(delayVectorCatalogueNo(3)).toBe('DV—004');
    expect(delayVectorCatalogueNo(41)).toBe('DV—042');
  });
});

describe('buildBlockRows', () => {
  const tracks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, title: `Track ${i + 1}` }));

  it('emits one labelled row per track, in order, with catalogue numbers', () => {
    const { rows } = buildBlockRows(tracks(3), 12);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.catalogueNo)).toEqual(['DV—001', 'DV—002', 'DV—003']);
    expect(rows.map((r) => r.track.id)).toEqual(['t1', 't2', 't3']);
    expect(rows.map((r) => r.index)).toEqual([0, 1, 2]);
  });

  it('counts the unwritten flats against the block minimum — never pads with rows', () => {
    expect(buildBlockRows([], 12)).toEqual({ rows: [], unreleased: 12 });
    expect(buildBlockRows(tracks(3), 12).unreleased).toBe(9);
    expect(buildBlockRows(tracks(11), 12).unreleased).toBe(1);
    expect(buildBlockRows(tracks(12), 12).unreleased).toBe(0);
    // A fuller catalogue than the façade minimum has nothing unwritten.
    expect(buildBlockRows(tracks(16), 12).unreleased).toBe(0);
  });

  it('never emits duplicate keys', () => {
    const { rows } = buildBlockRows(tracks(9), 12);
    const keys = rows.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('delayVectorUnreleasedLine', () => {
  it('renders the compact caption copy with correct pluralisation', () => {
    expect(delayVectorUnreleasedLine(1)).toBe('1 FLAT STILL DARK — NOTHING TRANSMITTED YET');
    expect(delayVectorUnreleasedLine(9)).toBe('9 FLATS STILL DARK — NOTHING TRANSMITTED YET');
  });
});
