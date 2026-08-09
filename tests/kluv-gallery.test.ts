import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  KLUV_GALLERY_IMAGES,
  KLUV_HOME,
  kluvImageAlt,
  kluvImageBaseName,
} from '@/lib/kluv';

/**
 * The K-LUV gallery renders every image from the checked-in Drive manifest
 * (public/k-luv/images.json). These tests pin the manifest to the verified
 * download: exactly 51 entries, all local files present on disk, original
 * Drive ids/names preserved, and no remote Drive URLs leaking into the
 * rendered image paths.
 */
describe('K-LUV gallery manifest', () => {
  it('contains exactly 51 entries', () => {
    expect(KLUV_GALLERY_IMAGES).toHaveLength(51);
  });

  it('uses unique Drive ids and unique local files', () => {
    const ids = new Set(KLUV_GALLERY_IMAGES.map((i) => i.id));
    const files = new Set(KLUV_GALLERY_IMAGES.map((i) => i.file));
    expect(ids.size).toBe(KLUV_GALLERY_IMAGES.length);
    expect(files.size).toBe(KLUV_GALLERY_IMAGES.length);
  });

  it('points every entry at a local /k-luv/images/ asset that exists on disk', () => {
    for (const image of KLUV_GALLERY_IMAGES) {
      expect(image.file.startsWith('/k-luv/images/')).toBe(true);
      expect(image.file).not.toContain('drive.google.com');
      const abs = join(process.cwd(), 'public', image.file);
      expect(existsSync(abs), `${image.file} is missing`).toBe(true);
      expect(statSync(abs).size, `${image.file} looks empty`).toBeGreaterThan(0);
    }
  });

  it('preserves original Drive names, ids and source URLs as provenance', () => {
    for (const image of KLUV_GALLERY_IMAGES) {
      expect(image.id.trim().length).toBeGreaterThan(0);
      expect(image.name.trim().length).toBeGreaterThan(0);
      expect(image.driveUrl).toContain(image.id);
      // Local file names embed the Drive id so the source stays traceable.
      expect(image.file).toContain(image.id);
    }
  });
});

describe('kluvImageAlt', () => {
  it('derives alt text from the original file name and gallery position', () => {
    const image = KLUV_GALLERY_IMAGES[0];
    const alt = kluvImageAlt(image, 0);
    expect(alt).toContain('K-LUV photo 1');
    expect(alt).toContain(kluvImageBaseName(image));
    expect(alt).not.toContain('.png');
  });

  it('gives every image non-empty, position-aware alt text', () => {
    KLUV_GALLERY_IMAGES.forEach((image, index) => {
      const alt = kluvImageAlt(image, index);
      expect(alt).toContain(`K-LUV photo ${index + 1}`);
      expect(alt.length).toBeGreaterThan(20);
    });
  });
});

describe('K-LUV home copy', () => {
  it('keeps hero, listen, gallery and albums copy non-empty', () => {
    for (const section of [KLUV_HOME.hero, KLUV_HOME.listen, KLUV_HOME.gallery, KLUV_HOME.albums]) {
      for (const value of Object.values(section)) {
        if (typeof value === 'string') expect(value.trim().length).toBeGreaterThan(0);
      }
    }
    expect(KLUV_HOME.gallery.countLabel(51)).toBe('51 photos');
  });
});
