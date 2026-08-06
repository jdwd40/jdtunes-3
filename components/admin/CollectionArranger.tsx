'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowUp, ArrowDown, GripVertical, X, Plus } from 'lucide-react';
import { setAlbumTracksAction, setPlaylistTracksAction } from '@/app/actions/admin';

export interface ArrangeTrack {
  id: string;
  title: string;
  artists: string;
}

/**
 * One-workspace arranger: current ordered membership + searchable library.
 * Dirty-state tracking with unsaved-change warning; drag-and-drop plus
 * up/down buttons as a touch-friendly alternative.
 */
export function CollectionArranger({
  kind,
  collectionId,
  collectionTitle,
  initial,
  library,
}: {
  kind: 'album' | 'playlist';
  collectionId: string;
  collectionTitle: string;
  initial: ArrangeTrack[];
  library: ArrangeTrack[];
}) {
  const [members, setMembers] = useState<ArrangeTrack[]>(initial);
  const [saved, setSaved] = useState<ArrangeTrack[]>(initial);
  const [search, setSearch] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const dirty = useMemo(
    () => members.length !== saved.length || members.some((m, i) => m.id !== saved[i]?.id),
    [members, saved],
  );

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const memberIds = new Set(members.map((m) => m.id));
  const q = search.trim().toLowerCase();
  const candidates = library.filter(
    (t) => !memberIds.has(t.id) && (!q || t.title.toLowerCase().includes(q) || t.artists.toLowerCase().includes(q)),
  );

  const move = (from: number, to: number) => {
    if (to < 0 || to >= members.length) return;
    setMembers((m) => {
      const n = [...m];
      const [it] = n.splice(from, 1);
      n.splice(to, 0, it);
      return n;
    });
  };

  const save = () =>
    startTransition(async () => {
      const ids = members.map((m) => m.id);
      const res = kind === 'album' ? await setAlbumTracksAction(collectionId, ids) : await setPlaylistTracksAction(collectionId, ids);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSaved(members);
      toast.success('Order saved.');
      router.refresh();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Tracks in “{collectionTitle}” ({members.length})
          </h2>
          {dirty && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--warning)]">Unsaved changes</span>
              <button
                onClick={() => setMembers(saved)}
                className="rounded-md border border-[var(--border-light)] px-3 py-1 text-xs"
              >
                Undo
              </button>
              <button
                onClick={save}
                disabled={pending}
                className="rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
              >
                {pending ? 'Saving…' : 'Save order'}
              </button>
            </div>
          )}
        </div>
        <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          {members.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-[var(--text-dim)]">Empty — add tracks from the library.</li>
          )}
          {members.map((t, i) => (
            <li
              key={t.id}
              draggable
              onDragStart={() => setDragIndex(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== i) move(dragIndex, i);
                setDragIndex(null);
              }}
              className="flex items-center gap-2 px-3 py-2"
            >
              <GripVertical size={15} className="cursor-grab text-[var(--text-dim)]" />
              <span className="w-6 text-right text-xs tabular-nums text-[var(--text-dim)]">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{t.title}</span>
                <span className="block truncate text-xs text-[var(--text-dim)]">{t.artists}</span>
              </div>
              <button onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move up" className="text-[var(--text-muted)] disabled:opacity-30">
                <ArrowUp size={14} />
              </button>
              <button
                onClick={() => move(i, i + 1)}
                disabled={i === members.length - 1}
                aria-label="Move down"
                className="text-[var(--text-muted)] disabled:opacity-30"
              >
                <ArrowDown size={14} />
              </button>
              <button
                onClick={() => setMembers((m) => m.filter((x) => x.id !== t.id))}
                aria-label="Remove from collection"
                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Track library</h2>
        <input
          type="search"
          placeholder="Search library…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <ul className="max-h-[32rem] divide-y divide-[var(--border)] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          {candidates.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-[var(--text-dim)]">
              {library.length === 0 ? 'No tracks uploaded yet.' : 'No matching tracks.'}
            </li>
          )}
          {candidates.map((t) => (
            <li key={t.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{t.title}</span>
                <span className="block truncate text-xs text-[var(--text-dim)]">{t.artists}</span>
              </div>
              <button
                onClick={() => setMembers((m) => [...m, t])}
                aria-label={`Add ${t.title}`}
                className="text-[var(--accent-light)] hover:text-[var(--accent-hover)]"
              >
                <Plus size={16} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
