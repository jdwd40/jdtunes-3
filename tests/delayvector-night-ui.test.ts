import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildBlockWindows,
  delayVectorCatalogueNo,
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

describe('buildBlockWindows', () => {
  const tracks = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, title: `Track ${i + 1}` }));

  it('pads an empty catalogue to a complete dark block', () => {
    const windows = buildBlockWindows([], 12);
    expect(windows).toHaveLength(12);
    expect(windows.every((w) => w.kind === 'dark')).toBe(true);
  });

  it('lights one window per track, in order, with catalogue numbers', () => {
    const windows = buildBlockWindows(tracks(3), 12);
    expect(windows).toHaveLength(12);
    const lit = windows.filter((w) => w.kind === 'track');
    expect(lit).toHaveLength(3);
    expect(lit.map((w) => (w.kind === 'track' ? w.catalogueNo : ''))).toEqual(['DV—001', 'DV—002', 'DV—003']);
    expect(windows.slice(3).every((w) => w.kind === 'dark')).toBe(true);
  });

  it('grows in whole floors of the column count', () => {
    const windows = buildBlockWindows(tracks(13), 12, 4);
    expect(windows).toHaveLength(16); // 13 tracks → 4 floors of 4
    expect(windows.filter((w) => w.kind === 'track')).toHaveLength(13);
    expect(windows.filter((w) => w.kind === 'dark')).toHaveLength(3);
  });

  it('never emits duplicate keys', () => {
    const windows = buildBlockWindows(tracks(9), 12);
    const keys = windows.map((w) => w.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
