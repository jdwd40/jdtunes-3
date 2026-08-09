'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import { kluvImageAlt, type KLuvGalleryImage } from '@/lib/kluv';

/**
 * K-LUV photo gallery — responsive editorial grid + keyboard-accessible
 * lightbox. Client component so the home page itself can stay a Server
 * Component. Every manifest image renders as a visible grid tile (no
 * hover-only reveals); clicking/tapping a tile (or pressing Enter/Space on
 * it) opens the lightbox with previous/next controls and Escape to close.
 * Broken images degrade to a labelled placeholder without collapsing layout.
 */
export function KLuvGallery({ images }: { images: KLuvGalleryImage[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const markBroken = useCallback((id: string) => {
    setBroken((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);

  const open = useCallback((index: number, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setOpenIndex(index);
  }, []);

  const close = useCallback(() => setOpenIndex(null), []);

  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) =>
        current === null ? current : (current + delta + images.length) % images.length,
      );
    },
    [images.length],
  );

  // Lightbox side-effects: initial focus, focus restore, scroll lock, keys.
  // Keyed on the boolean only — stepping between photos must not re-run this
  // (re-adding listeners and stealing focus on every arrow key).
  const isOpen = openIndex !== null;
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpenIndex(null);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      triggerRef.current?.focus();
      triggerRef.current = null;
    };
  }, [isOpen, step]);

  if (images.length === 0) return null;

  const active = openIndex === null ? null : images[openIndex];

  return (
    <>
      <ul className="kluv-gallery-grid" role="list" aria-label="K-LUV photo gallery">
        {images.map((image, index) => {
          const alt = kluvImageAlt(image, index);
          const isBroken = broken.has(image.id);
          return (
            <li key={image.id} className="kluv-gallery-item">
              <button
                type="button"
                className="kluv-gallery-tile"
                onClick={(e) => open(index, e.currentTarget)}
                aria-label={`${alt} — open full view`}
              >
                {isBroken ? (
                  <span className="kluv-gallery-broken" role="img" aria-label={alt}>
                    <ImageOff size={22} aria-hidden="true" />
                    <span className="kluv-gallery-broken-label">Photo unavailable</span>
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={image.file}
                    alt={alt}
                    loading="lazy"
                    decoding="async"
                    onError={() => markBroken(image.id)}
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {active && openIndex !== null && (
        <div
          className="kluv-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${kluvImageAlt(active, openIndex)} — full view`}
          onClick={close}
        >
          <figure
            className="kluv-lightbox-stage"
            onClick={(e) => e.stopPropagation()}
          >
            {broken.has(active.id) ? (
              <div className="kluv-lightbox-broken" role="img" aria-label={kluvImageAlt(active, openIndex)}>
                <ImageOff size={40} aria-hidden="true" />
                <p>This photo could not be loaded.</p>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={active.id}
                src={active.file}
                alt={kluvImageAlt(active, openIndex)}
                decoding="async"
                onError={() => markBroken(active.id)}
              />
            )}
            <figcaption className="kluv-lightbox-caption">
              <span className="kluv-lightbox-count" aria-live="polite">
                {openIndex + 1} / {images.length}
              </span>
              <span className="kluv-lightbox-name">{active.name}</span>
            </figcaption>

            <button
              ref={closeRef}
              type="button"
              className="kluv-lightbox-btn kluv-lightbox-close"
              onClick={close}
              aria-label="Close photo viewer"
            >
              <X size={22} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="kluv-lightbox-btn kluv-lightbox-prev"
              onClick={() => step(-1)}
              aria-label="Previous photo"
            >
              <ChevronLeft size={26} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="kluv-lightbox-btn kluv-lightbox-next"
              onClick={() => step(1)}
              aria-label="Next photo"
            >
              <ChevronRight size={26} aria-hidden="true" />
            </button>
          </figure>
        </div>
      )}
    </>
  );
}
