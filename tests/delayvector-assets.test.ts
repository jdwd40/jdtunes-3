import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The Delay Vector hero and editorial strip reference these bundled assets by
 * literal path (app/globals.css + app/page.tsx). They are WebP derivatives of
 * the user-supplied rasters in public/brand/delayvector/source/ — keep them
 * present and small so the home page stays light.
 */
const BUNDLED_SCENE_ASSETS = [
  'public/brand/delayvector/hero-dj.webp',
  'public/brand/delayvector/strip-rave.webp',
  'public/brand/delayvector/strip-pirate.webp',
  'public/brand/delayvector/strip-estate.webp',
];

describe('Delay Vector bundled scene assets', () => {
  it.each(BUNDLED_SCENE_ASSETS)('%s exists as an optimised local asset', (rel) => {
    const abs = join(process.cwd(), rel);
    expect(existsSync(abs), `${rel} is missing`).toBe(true);
    const kb = statSync(abs).size / 1024;
    expect(kb, `${rel} looks empty or truncated`).toBeGreaterThan(10);
    expect(kb, `${rel} is too heavy — re-encode the derivative`).toBeLessThan(400);
  });
});
