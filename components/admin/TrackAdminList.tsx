'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Star, Pencil, Trash2 } from 'lucide-react';
import { toggleHomepageFeatureAction, deleteTrackAction } from '@/app/actions/admin';

export interface AdminTrackRow {
  id: string;
  title: string;
  artists: string;
  play_count: number;
  favourite_count: number;
  download_count: number;
  featured: boolean;
}

export function TrackAdminList({ tracks }: { tracks: AdminTrackRow[] }) {
  const [filter, setFilter] = useState('');
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const q = filter.trim().toLowerCase();
  const visible = q ? tracks.filter((t) => t.title.toLowerCase().includes(q) || t.artists.toLowerCase().includes(q)) : tracks;

  return (
    <div className="space-y-3">
      <input
        type="search"
        placeholder="Filter tracks…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="w-full max-w-md rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
      />
      <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
        <table className="w-full text-sm">
          <thead className="bg-[var(--bg-elev2)] text-left text-xs text-[var(--text-muted)]">
            <tr>
              <th className="px-3 py-2">Title</th>
              <th className="px-3 py-2">Artists</th>
              <th className="px-3 py-2 text-right">Plays</th>
              <th className="px-3 py-2 text-right">Favs</th>
              <th className="px-3 py-2 text-right">DLs</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] bg-[var(--bg-elev)]">
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-[var(--text-dim)]">
                  {tracks.length === 0 ? 'No tracks yet — upload your first MP3.' : 'No tracks match the filter.'}
                </td>
              </tr>
            )}
            {visible.map((t) => (
              <tr key={t.id} className="hover:bg-[var(--bg-elev2)]">
                <td className="px-3 py-2 font-medium">
                  <a href={`/track/${t.id}`} className="hover:text-[var(--accent-hover)]">
                    {t.title}
                  </a>
                </td>
                <td className="px-3 py-2 text-[var(--text-muted)]">{t.artists}</td>
                <td className="px-3 py-2 text-right tabular-nums">{t.play_count}</td>
                <td className="px-3 py-2 text-right tabular-nums">{t.favourite_count}</td>
                <td className="px-3 py-2 text-right tabular-nums">{t.download_count}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      title={
                        t.featured
                          ? 'Unfeature from homepage only (keeps track + albums)'
                          : 'Feature on homepage (does not change albums)'
                      }
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await toggleHomepageFeatureAction('track', t.id, !t.featured);
                          if (!res.ok) toast.error(res.error);
                          else toast.success(t.featured ? 'Removed from featured.' : 'Added to featured.');
                          router.refresh();
                        })
                      }
                      className={t.featured ? 'text-[var(--warning)]' : 'text-[var(--text-dim)] hover:text-[var(--warning)]'}
                    >
                      <Star size={16} fill={t.featured ? 'currentColor' : 'none'} />
                    </button>
                    <a href={`/admin/tracks/${t.id}`} title="Edit" className="text-[var(--text-muted)] hover:text-[var(--accent-hover)]">
                      <Pencil size={16} />
                    </a>
                    <button
                      title="Delete track permanently from library and albums"
                      disabled={pending}
                      onClick={() => {
                        if (
                          !confirm(
                            `Permanently delete “${t.title}” from the library?\n\n` +
                              `This removes audio, cover, comments, favourites, and album/playlist links.\n\n` +
                              `To only remove it from the homepage featured list, cancel and use the star instead.`,
                          )
                        )
                          return;
                        startTransition(async () => {
                          const res = await deleteTrackAction(t.id);
                          if (!res.ok) toast.error(res.error);
                          else toast.success('Track deleted.');
                          router.refresh();
                        });
                      }}
                      className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
