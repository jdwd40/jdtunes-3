'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Star, StarOff, Plus } from 'lucide-react';
import { setFeaturedTracksAction, unfeatureTrackAction, toggleHomepageFeatureAction } from '@/app/actions/admin';

export interface FeaturedTrackRow {
  id: string;
  title: string;
  artists: string;
  albums: string;
  featured: boolean;
  position: number | null;
}

/**
 * Dedicated featured-tracks list. Completely independent of album membership:
 * starring/unstarring only writes homepage_features; album track lists are untouched.
 */
export function FeaturedTracksManager({ tracks }: { tracks: FeaturedTrackRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState('');
  const [pickId, setPickId] = useState('');

  const featured = useMemo(
    () =>
      tracks
        .filter((t) => t.featured)
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.title.localeCompare(b.title)),
    [tracks],
  );
  const unfeatured = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return tracks
      .filter((t) => !t.featured)
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.artists.toLowerCase().includes(q))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [tracks, filter]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string) => {
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error || 'Something went wrong.');
      else if (okMsg) toast.success(okMsg);
      router.refresh();
    });
  };

  return (
    <div className="space-y-8">
      <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] px-4 py-3 text-sm text-[var(--text-muted)]">
        Featured tracks are a <strong className="text-[var(--text)]">separate homepage list</strong> from albums.
        Removing a track here only unfeatures it — the track stays in the library and in every album it belongs to.
        Deleting a track permanently is only available from the Tracks admin page.
      </p>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Featured on homepage ({featured.length})</h2>
          {featured.length > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm('Clear the entire featured-tracks list? Tracks and albums are not deleted.')) return;
                run(() => setFeaturedTracksAction([]), 'Featured tracks cleared.');
              }}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--danger)]"
            >
              Clear all featured tracks
            </button>
          )}
        </div>

        {featured.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--border-light)] px-4 py-8 text-center text-sm text-[var(--text-dim)]">
            No featured tracks yet. Add one below.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
            {featured.map((t, i) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:flex-nowrap">
                <span className="w-6 text-right text-xs tabular-nums text-[var(--text-dim)]">{i + 1}</span>
                <Star size={16} className="shrink-0 text-[var(--warning)]" fill="currentColor" />
                <div className="min-w-0 flex-1">
                  <a href={`/track/${t.id}`} className="block truncate text-sm font-medium hover:text-[var(--accent-hover)]">
                    {t.title}
                  </a>
                  <p className="truncate text-xs text-[var(--text-muted)]">
                    {t.artists || 'Unknown artist'}
                    {t.albums ? ` · Albums: ${t.albums}` : ' · Not on any album'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={pending}
                  title="Remove from featured only — keeps track and albums"
                  onClick={() => run(() => unfeatureTrackAction(t.id), `Unfeatured “${t.title}”.`)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-xs text-[var(--text-muted)] hover:border-[var(--warning)] hover:text-[var(--warning)]"
                >
                  <StarOff size={14} /> Unfeature
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Add a track to featured</h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            placeholder="Filter library…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full max-w-xs rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <select
            value={pickId}
            onChange={(e) => setPickId(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          >
            <option value="">Select a track…</option>
            {unfeatured.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
                {t.artists ? ` — ${t.artists}` : ''}
                {t.albums ? ` [${t.albums}]` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={pending || !pickId}
            onClick={() => {
              if (!pickId) return;
              const id = pickId;
              setPickId('');
              run(() => toggleHomepageFeatureAction('track', id, true), 'Added to featured.');
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Plus size={16} /> Feature
          </button>
        </div>
        <p className="text-xs text-[var(--text-dim)]">
          Album uploads never auto-feature tracks. Star tracks here (or on the Tracks page) when you want them on the homepage.
        </p>
      </section>
    </div>
  );
}
