'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface AlbumOption {
  id: string;
  title: string;
}

/** Single MP3 upload with per-file progress, metadata review, cover + artist assignment. */
export function UploadForm({ albums }: { albums: AlbumOption[] }) {
  const router = useRouter();
  const audioRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [coverName, setCoverName] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [artists, setArtists] = useState('');
  const [genre, setGenre] = useState('');
  const [youtubeId, setYoutubeId] = useState('');
  const [description, setDescription] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [albumId, setAlbumId] = useState('');

  const submit = () => {
    const file = audioRef.current?.files?.[0];
    if (!file) {
      setError('Choose an MP3 file first.');
      return;
    }
    setBusy(true);
    setError(null);
    setProgress(0);

    const form = new FormData();
    form.append('file', file);
    const cover = coverRef.current?.files?.[0];
    if (cover) form.append('cover', cover);
    if (title.trim()) form.append('title', title.trim());
    if (artists.trim()) form.append('artists', artists.trim());
    if (genre.trim()) form.append('genre', genre.trim());
    if (youtubeId.trim()) form.append('youtube_id', youtubeId.trim());
    if (description.trim()) form.append('description', description.trim());
    if (lyrics.trim()) form.append('lyrics', lyrics.trim());
    if (albumId) form.append('album_id', albumId);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload');
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      setBusy(false);
      try {
        const json = JSON.parse(xhr.responseText);
        if (!json.ok) {
          setError(json.error || 'Upload failed');
          return;
        }
        router.push(`/admin/tracks/${json.trackId}`);
        router.refresh();
      } catch {
        setError(`Upload failed (HTTP ${xhr.status})`);
      }
    };
    xhr.onerror = () => {
      setBusy(false);
      setError('Network error during upload.');
    };
    xhr.send(form);
  };

  const inputCls =
    'w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]';

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <label className="mb-2 block text-sm font-medium">MP3 file (max 50MB) *</label>
        <input
          ref={audioRef}
          type="file"
          accept="audio/mpeg,.mp3"
          onChange={(e) => setAudioName(e.target.files?.[0]?.name || null)}
          className="block w-full text-sm text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent)] file:px-4 file:py-2 file:text-sm file:text-[var(--accent-contrast)] hover:file:bg-[var(--accent-hover)]"
        />
        {audioName && <p className="mt-1 text-xs text-[var(--text-dim)]">{audioName}</p>}
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <label className="mb-2 block text-sm font-medium">Cover image (optional if embedded in MP3)</label>
        <input
          ref={coverRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => setCoverName(e.target.files?.[0]?.name || null)}
          className="block w-full text-sm text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--surface)] file:px-4 file:py-2 file:text-sm hover:file:bg-[var(--bg-elev2)]"
        />
        {coverName && <p className="mt-1 text-xs text-[var(--text-dim)]">{coverName}</p>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium">Title</label>
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Defaults to MP3 metadata / filename" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Artists (comma-separated) *</label>
          <input className={inputCls} value={artists} onChange={(e) => setArtists(e.target.value)} placeholder="e.g. JD, Guest Artist" />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Genre</label>
          <input className={inputCls} value={genre} onChange={(e) => setGenre(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">YouTube video ID</label>
          <input className={inputCls} value={youtubeId} onChange={(e) => setYoutubeId(e.target.value)} placeholder="11 characters, optional" />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Album (optional)</label>
          <select className={inputCls} value={albumId} onChange={(e) => setAlbumId(e.target.value)}>
            <option value="">— none —</option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Description</label>
          <textarea className={inputCls} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Lyrics</label>
          <textarea className={inputCls} rows={5} value={lyrics} onChange={(e) => setLyrics(e.target.value)} />
        </div>
      </div>

      {busy && (
        <div className="h-2 overflow-hidden rounded-full bg-[var(--surface)]">
          <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}

      <button
        onClick={submit}
        disabled={busy}
        className="rounded-md bg-[var(--accent)] px-6 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        {busy ? `Uploading… ${progress}%` : 'Upload & publish'}
      </button>
    </div>
  );
}
