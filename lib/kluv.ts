import manifest from '@/public/k-luv/images.json';

/**
 * K-LUV site content — copy constants plus the typed photo-gallery manifest.
 *
 * The gallery images were downloaded from the Google Drive folder
 * `K-Luv/Images` into `public/k-luv/images/`; `public/k-luv/images.json` is
 * the provenance manifest (original Drive ids, file names and URLs). The UI
 * renders ONLY the local `/k-luv/images/...` paths — Drive URLs are kept here
 * for provenance and must never be rendered in the page.
 */

export interface KLuvGalleryImage {
  /** Google Drive file id (preserved from the source folder). */
  id: string;
  /** Original Drive file name — the basis for accessible alt text. */
  name: string;
  /** Drive last-modified timestamp (provenance). */
  modifiedTime: string;
  /** Local public path, e.g. `/k-luv/images/001-<drive-id>.png`. */
  file: string;
  /** Original Drive URL — provenance only, never rendered. */
  driveUrl: string;
}

/** All 51 verified gallery photos, in manifest order. */
export const KLUV_GALLERY_IMAGES: KLuvGalleryImage[] = manifest;

/** Original file name without the extension, used inside alt text. */
export function kluvImageBaseName(image: KLuvGalleryImage): string {
  return image.name.replace(/\.[a-z0-9]+$/i, '');
}

/**
 * Meaningful accessible alt text derived from the original Drive file name.
 * The source names are opaque UUIDs, so the alt text leads with a human label
 * (position in the K-LUV gallery) and keeps the original name for identity.
 */
export function kluvImageAlt(image: KLuvGalleryImage, index: number): string {
  return `K-LUV photo ${index + 1} — original file ${kluvImageBaseName(image)}`;
}

export const KLUV_HOME = {
  hero: {
    kicker: 'K-LUV',
    title: 'Polished pop, straight from K-LUV.',
    subtitle:
      'Glossy hooks, velvet vocals and late-night sparkle — every track streamed straight from the K-LUV library.',
    listenCta: 'Listen now',
    galleryCta: 'View the gallery',
    albumsCta: 'Browse albums',
  },
  listen: {
    kicker: 'The music',
    title: 'Listen now',
    intro:
      'Press play and let the whole K-LUV selection run — the queue keeps rolling through every track below.',
    playAllLabel: 'Play the selection',
    browseCta: 'Browse the library',
    emptyTitle: 'The K-LUV catalogue is on its way',
    emptyHint:
      'The player is ready and waiting — as soon as the first tracks are published they will land here, ready to stream.',
  },
  gallery: {
    kicker: 'The look',
    title: 'Photo gallery',
    intro:
      'The full K-LUV image set — every frame from the archive. Tap any photo to view it full-screen.',
    countLabel: (count: number) => `${count} photos`,
  },
  albums: {
    kicker: 'The records',
    title: 'Albums',
    selectorHeading: 'Pick another record',
    emptyTitle: 'No albums yet',
    emptyHint: 'Albums appear here in full glamour as soon as they are published.',
  },
} as const;
