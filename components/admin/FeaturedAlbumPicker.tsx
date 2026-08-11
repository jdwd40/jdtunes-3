'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Star } from 'lucide-react';
import { setFeaturedAlbumAction } from '@/app/actions/admin';

/**
 * Featured-album control for the admin Albums page (issue #14). Shows the current
 * selection for the admin-selected site and lets the admin select/change (Save) or
 * clear it. This is the singular discography lead — separate from the per-row
 * homepage feature stars managed in CollectionManager.
 */
export function FeaturedAlbumPicker({
  albums,
  currentId,
  currentTitle,
}: {
  /** Albums of the current admin site, in display order. */
  albums: { id: string; title: string }[];
  /** Currently featured album id (null when unset). */
  currentId: string | null;
  /** Title of the currently featured album (null when unset). */
  currentTitle: string | null;
}) {
  const [selectedId, setSelectedId] = useState<string>(currentId ?? '');
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const dirty = selectedId !== (currentId ?? '');

  const save = () =>
    startTransition(async () => {
      const res = await setFeaturedAlbumAction(selectedId === '' ? null : selectedId);
      if (!res.ok) toast.error(res.error || 'Failed');
      else toast.success(selectedId === '' ? 'Featured album cleared.' : 'Featured album saved.');
      router.refresh();
    });

  const clear = () =>
    startTransition(async () => {
      const res = await setFeaturedAlbumAction(null);
      if (!res.ok) toast.error(res.error || 'Failed');
      else {
        setSelectedId('');
        toast.success('Featured album cleared.');
      }
      router.refresh();
    });

  return (
    <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
      <div className="flex items-center gap-2">
        <Star size={16} className="text-[var(--accent)]" aria-hidden="true" />
        <h2 className="text-sm font-semibold">Featured album</h2>
      </div>
      <p className="text-sm text-[var(--text-muted)]">
        {currentTitle ? (
          <>
            Currently featured: <span className="font-medium text-[var(--text)]">{currentTitle}</span>
          </>
        ) : (
          'No featured album — the discography leads with the first release.'
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Featured album"
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          disabled={pending}
          className="min-w-56 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        >
          <option value="">— None —</option>
          {albums.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
        <button
          onClick={save}
          disabled={pending || !dirty}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
        {currentId && (
          <button
            onClick={clear}
            disabled={pending}
            className="rounded-md border border-[var(--border)] px-4 py-2 text-sm text-[var(--text-muted)] hover:border-[var(--border-light)] disabled:opacity-50"
          >
            Clear
          </button>
        )}
      </div>
      <p className="text-xs text-[var(--text-dim)]">
        The featured album is the release the public discography opens with. Other albums remain selectable.
      </p>
    </div>
  );
}
