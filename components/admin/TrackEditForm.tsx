'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { updateTrackAction, setTrackArtistsAction, deleteTrackAction, setTrackImageAction } from '@/app/actions/admin';
import { ImageUploadButton } from './ImageUploadButton';

export interface TrackEditData {
  id: string;
  title: string;
  genre: string | null;
  description: string | null;
  lyrics: string | null;
  youtube_id: string | null;
  artistsCsv: string;
  imageUrl: string | null;
  play_count: number;
  favourite_count: number;
  download_count: number;
}

export function TrackEditForm({ track }: { track: TrackEditData }) {
  const [title, setTitle] = useState(track.title);
  const [genre, setGenre] = useState(track.genre || '');
  const [description, setDescription] = useState(track.description || '');
  const [lyrics, setLyrics] = useState(track.lyrics || '');
  const [youtubeId, setYoutubeId] = useState(track.youtube_id || '');
  const [artistsCsv, setArtistsCsv] = useState(track.artistsCsv);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const inputCls =
    'w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]';

  const save = () =>
    startTransition(async () => {
      const meta = await updateTrackAction(track.id, { title, genre, description, lyrics, youtube_id: youtubeId });
      if (!meta.ok) {
        toast.error(meta.error);
        return;
      }
      const art = await setTrackArtistsAction(
        track.id,
        artistsCsv.split(',').map((s) => s.trim()).filter(Boolean),
      );
      if (!art.ok) {
        toast.error(art.error);
        return;
      }
      toast.success('Track saved.');
      router.refresh();
    });

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center gap-4">
        <ImageUploadButton
          currentUrl={track.imageUrl}
          label="Replace cover"
          onUploaded={(path) =>
            startTransition(async () => {
              const res = await setTrackImageAction(track.id, path);
              if (!res.ok) toast.error(res.error);
              else toast.success('Cover updated.');
              router.refresh();
            })
          }
        />
        <p className="text-xs text-[var(--text-dim)]">
          {track.play_count} plays · {track.favourite_count} favourites · {track.download_count} downloads
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Title *</label>
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Artists (comma-separated) *</label>
          <input className={inputCls} value={artistsCsv} onChange={(e) => setArtistsCsv(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Genre</label>
          <input className={inputCls} value={genre} onChange={(e) => setGenre(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">YouTube video ID</label>
          <input className={inputCls} value={youtubeId} onChange={(e) => setYoutubeId(e.target.value)} placeholder="11 chars or empty" />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Description</label>
          <textarea className={inputCls} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Lyrics</label>
          <textarea className={inputCls} rows={6} value={lyrics} onChange={(e) => setLyrics(e.target.value)} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={save}
          disabled={pending}
          className="rounded-md bg-[var(--accent)] px-6 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {pending ? 'Saving…' : 'Save changes'}
        </button>
        <a href={`/track/${track.id}`} className="text-sm text-[var(--accent-light)] hover:underline">
          View public page
        </a>
        <button
          disabled={pending}
          onClick={() => {
            if (
              !confirm(
                'Permanently delete this track from the library?\n\n' +
                  'Audio, cover, comments, favourites and all album/playlist links are removed.\n\n' +
                  'This is not the same as unfeaturing — to only remove it from the homepage featured list, cancel and use Admin → Featured.',
              )
            )
              return;
            startTransition(async () => {
              const res = await deleteTrackAction(track.id);
              if (!res.ok) {
                toast.error(res.error);
                return;
              }
              toast.success('Track deleted.');
              router.push('/admin/tracks');
              router.refresh();
            });
          }}
          className="ml-auto rounded-md border border-[var(--danger)] px-4 py-2 text-sm text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white"
        >
          Delete track
        </button>
      </div>
    </div>
  );
}
