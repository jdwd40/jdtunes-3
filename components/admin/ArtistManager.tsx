'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Star, Pencil, Trash2 } from 'lucide-react';
import { saveArtistAction, deleteArtistAction, toggleHomepageFeatureAction } from '@/app/actions/admin';
import { ImageUploadButton } from './ImageUploadButton';

export interface AdminArtistRow {
  id: string;
  name: string;
  slug: string;
  bio: string | null;
  image_url: string | null;
  track_count: number;
  featured: boolean;
}

export function ArtistManager({ artists }: { artists: AdminArtistRow[] }) {
  const [editing, setEditing] = useState<AdminArtistRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const startEdit = (a: AdminArtistRow) => {
    setEditing(a);
    setCreating(false);
    setName(a.name);
    setBio(a.bio || '');
    setImagePath(null);
  };
  const startCreate = () => {
    setEditing(null);
    setCreating(true);
    setName('');
    setBio('');
    setImagePath(null);
  };

  const save = () =>
    startTransition(async () => {
      const res = await saveArtistAction(editing ? editing.id : null, { name, bio, image_path: imagePath });
      if (!res.ok) {
        toast.error(res.error || 'Failed');
        return;
      }
      toast.success(editing ? 'Artist updated.' : 'Artist created.');
      setEditing(null);
      setCreating(false);
      router.refresh();
    });

  const inputCls =
    'w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]';

  return (
    <div className="space-y-4">
      <button onClick={startCreate} className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]">
        + New artist
      </button>

      {(creating || editing) && (
        <div className="space-y-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-elev)] p-4">
          <h2 className="text-sm font-semibold">{editing ? `Edit ${editing.name}` : 'New artist'}</h2>
          <input className={inputCls} placeholder="Name *" value={name} onChange={(e) => setName(e.target.value)} />
          <textarea className={inputCls} placeholder="Bio" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
          <ImageUploadButton currentUrl={editing?.image_url} label="Artist image" onUploaded={(p) => setImagePath(p)} />
          <div className="flex gap-2">
            <button onClick={save} disabled={pending || !name.trim()} className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-sm text-[var(--accent-contrast)] disabled:opacity-50">
              {pending ? 'Saving…' : 'Save'}
            </button>
            <button onClick={() => { setEditing(null); setCreating(false); }} className="rounded-md border border-[var(--border-light)] px-4 py-1.5 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
        {artists.length === 0 && <li className="px-4 py-6 text-center text-sm text-[var(--text-dim)]">No artists yet. They are created automatically on upload, or add one manually.</li>}
        {artists.map((a) => (
          <li key={a.id} className="flex items-center gap-3 px-4 py-3">
            <div className="h-10 w-10 overflow-hidden rounded-full bg-[var(--surface)]">
              {a.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.image_url} alt="" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <a href={`/artist/${a.slug}`} className="text-sm font-medium hover:text-[var(--accent-hover)]">
                {a.name}
              </a>
              <p className="text-xs text-[var(--text-dim)]">{a.track_count} tracks</p>
            </div>
            <button
              title={a.featured ? 'Unfeature' : 'Feature on homepage'}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await toggleHomepageFeatureAction('artist', a.id, !a.featured);
                  router.refresh();
                })
              }
              className={a.featured ? 'text-[var(--warning)]' : 'text-[var(--text-dim)] hover:text-[var(--warning)]'}
            >
              <Star size={16} fill={a.featured ? 'currentColor' : 'none'} />
            </button>
            <button title="Edit" onClick={() => startEdit(a)} className="text-[var(--text-muted)] hover:text-[var(--accent-hover)]">
              <Pencil size={16} />
            </button>
            <button
              title="Delete"
              disabled={pending}
              onClick={() => {
                if (!confirm(`Delete artist “${a.name}”? Tracks remain but lose this artist link.`)) return;
                startTransition(async () => {
                  const res = await deleteArtistAction(a.id);
                  if (!res.ok) toast.error(res.error);
                  else toast.success('Artist deleted.');
                  router.refresh();
                });
              }}
              className="text-[var(--text-muted)] hover:text-[var(--danger)]"
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
