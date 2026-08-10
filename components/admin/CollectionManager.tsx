'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Star, Trash2, ArrowUp, ArrowDown, GripVertical, ListMusic } from 'lucide-react';
import {
  saveAlbumAction,
  deleteAlbumAction,
  reorderAlbumsAction,
  setAlbumImageAction,
  savePlaylistAction,
  deletePlaylistAction,
  reorderPlaylistsAction,
  toggleHomepageFeatureAction,
} from '@/app/actions/admin';
import { ImageUploadButton } from './ImageUploadButton';

export interface AdminCollectionRow {
  id: string;
  title: string;
  slug: string;
  cover_url: string | null;
  track_count: number;
  featured: boolean;
}

export function CollectionManager({ kind, items }: { kind: 'album' | 'playlist'; items: AdminCollectionRow[] }) {
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [coverPath, setCoverPath] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const router = useRouter();

  const kindLabel = kind === 'album' ? 'Album' : 'Playlist';
  const featureType = kind as 'album' | 'playlist';

  const persistOrder = (ordered: AdminCollectionRow[]) =>
    startTransition(async () => {
      const ids = ordered.map((i) => i.id);
      const res = kind === 'album' ? await reorderAlbumsAction(ids) : await reorderPlaylistsAction(ids);
      if (!res.ok) toast.error(res.error);
      router.refresh();
    });

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const n = [...items];
    const [it] = n.splice(from, 1);
    n.splice(to, 0, it);
    persistOrder(n);
  };

  const create = () =>
    startTransition(async () => {
      const res =
        kind === 'album'
          ? await saveAlbumAction(null, { title, cover_path: coverPath })
          : await savePlaylistAction(null, { title, cover_path: coverPath });
      if (!res.ok) {
        toast.error(res.error || 'Failed');
        return;
      }
      toast.success(`${kindLabel} created.`);
      setCreating(false);
      setTitle('');
      setCoverPath(null);
      router.refresh();
    });

  const remove = (item: AdminCollectionRow) => {
    if (!confirm(`Delete ${kind} “${item.title}”? Tracks are NOT deleted.`)) return;
    startTransition(async () => {
      const res = kind === 'album' ? await deleteAlbumAction(item.id) : await deletePlaylistAction(item.id);
      if (!res.ok) toast.error(res.error);
      else toast.success(`${kindLabel} deleted.`);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <button onClick={() => setCreating(true)} className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]">
        + New {kind}
      </button>

      {creating && (
        <div className="space-y-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-elev)] p-4">
          <h2 className="text-sm font-semibold">New {kind}</h2>
          <input
            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            placeholder="Title *"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <ImageUploadButton label="Cover image" onUploaded={(p) => setCoverPath(p)} />
          <div className="flex gap-2">
            <button onClick={create} disabled={pending || !title.trim()} className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-sm text-[var(--accent-contrast)] disabled:opacity-50">
              {pending ? 'Creating…' : 'Create'}
            </button>
            <button onClick={() => setCreating(false)} className="rounded-md border border-[var(--border-light)] px-4 py-1.5 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
        {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-[var(--text-dim)]">No {kind}s yet.</li>}
        {items.map((item, i) => (
          <li
            key={item.id}
            draggable
            onDragStart={() => setDragIndex(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== i) move(dragIndex, i);
              setDragIndex(null);
            }}
            className="flex items-center gap-3 px-4 py-3"
          >
            <GripVertical size={16} className="cursor-grab text-[var(--text-dim)]" />
            <div className="h-10 w-10 overflow-hidden rounded bg-[var(--surface)]">
              {item.cover_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.cover_url} alt="" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <a href={`/${kind}/${item.slug}`} className="text-sm font-medium hover:text-[var(--accent-hover)]">
                {item.title}
              </a>
              <p className="text-xs text-[var(--text-dim)]">{item.track_count} tracks</p>
              {kind === 'album' && (
                <div className="mt-1">
                  <ImageUploadButton
                    label="Replace cover"
                    onUploaded={(path) =>
                      startTransition(async () => {
                        const res = await setAlbumImageAction(item.id, path);
                        if (!res.ok) toast.error(res.error);
                        else toast.success('Cover updated.');
                        router.refresh();
                      })
                    }
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => move(i, i - 1)} disabled={i === 0 || pending} aria-label="Move up" className="text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30">
                <ArrowUp size={15} />
              </button>
              <button onClick={() => move(i, i + 1)} disabled={i === items.length - 1 || pending} aria-label="Move down" className="text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30">
                <ArrowDown size={15} />
              </button>
            </div>
            <a
              href={`/admin/${kind}s/${item.id}`}
              title={`Arrange tracks in this ${kind}`}
              className="text-[var(--text-muted)] hover:text-[var(--accent-hover)]"
            >
              <ListMusic size={16} />
            </a>
            <button
              title={item.featured ? 'Unfeature' : 'Feature on homepage'}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await toggleHomepageFeatureAction(featureType, item.id, !item.featured);
                  router.refresh();
                })
              }
              className={item.featured ? 'text-[var(--warning)]' : 'text-[var(--text-dim)] hover:text-[var(--warning)]'}
            >
              <Star size={16} fill={item.featured ? 'currentColor' : 'none'} />
            </button>
            <button title="Delete" disabled={pending} onClick={() => remove(item)} className="text-[var(--text-muted)] hover:text-[var(--danger)]">
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
