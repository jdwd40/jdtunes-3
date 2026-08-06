'use client';

import { useMemo, useRef, useState, type InputHTMLAttributes } from 'react';
import { useRouter } from 'next/navigation';

type TrackStatus = 'pending' | 'uploading' | 'done' | 'error';

interface TrackItem {
  file: File;
  name: string;
  size: number;
  status: TrackStatus;
  error?: string;
  trackId?: string;
}

interface ArtistOption {
  id: string;
  name: string;
}

function isMp3(file: File): boolean {
  return file.type === 'audio/mpeg' || /\.mp3$/i.test(file.name);
}

function folderNameFromFiles(files: File[]): string {
  for (const f of files) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    if (rel.includes('/')) {
      const top = rel.split('/')[0]?.trim();
      if (top) return top;
    }
  }
  return '';
}

function naturalName(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

function titleFromFilename(name: string): string {
  return name
    .replace(/\.mp3$/i, '')
    .replace(/^\d{1,3}[\s._-]+/, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

function uploadWithProgress(
  url: string,
  form: FormData,
  onProgress: (pct: number) => void,
): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json: JSON.parse(xhr.responseText) });
      } catch {
        resolve({ ok: false, status: xhr.status, json: { ok: false, error: `HTTP ${xhr.status}` } });
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.send(form);
  });
}

/** Folder → album: pick a directory of MP3s, name an artist, optional cover, upload sequentially. */
export function AlbumUploadForm({ artists }: { artists: ArtistOption[] }) {
  const router = useRouter();
  const folderRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);

  const [artist, setArtist] = useState('');
  const [title, setTitle] = useState('');
  const [coverName, setCoverName] = useState<string | null>(null);
  const [tracks, setTracks] = useState<TrackItem[]>([]);
  const [folderLabel, setFolderLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'creating' | 'uploading' | 'done' | 'error'>('idle');
  const [fileProgress, setFileProgress] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [albumSlug, setAlbumSlug] = useState<string | null>(null);

  const doneCount = useMemo(() => tracks.filter((t) => t.status === 'done').length, [tracks]);
  const errorCount = useMemo(() => tracks.filter((t) => t.status === 'error').length, [tracks]);

  const onFolderChange = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const all = Array.from(list);
    const mp3s = all
      .filter(isMp3)
      .sort((a, b) => naturalName(a.name, b.name))
      .map((file) => ({
        file,
        name: file.name,
        size: file.size,
        status: 'pending' as const,
      }));
    const folder = folderNameFromFiles(all);
    setFolderLabel(folder || `${mp3s.length} files`);
    setTracks(mp3s);
    if (!title.trim() && folder) setTitle(folder);
    setError(null);
    setPhase('idle');
    setAlbumId(null);
    setAlbumSlug(null);
  };

  const submit = async () => {
    if (busy) return;
    const artistName = artist.trim();
    const albumTitle = title.trim();
    if (!artistName) {
      setError('Enter an artist name (new or existing).');
      return;
    }
    if (!albumTitle) {
      setError('Album title is required (defaults from the folder name).');
      return;
    }
    if (tracks.length === 0) {
      setError('Choose a folder that contains at least one MP3.');
      return;
    }
    const oversized = tracks.find((t) => t.size > 50 * 1024 * 1024);
    if (oversized) {
      setError(`“${oversized.name}” exceeds the 50MB per-track limit.`);
      return;
    }

    setBusy(true);
    setError(null);
    setPhase('creating');
    setCurrentIndex(0);
    setFileProgress(0);

    try {
      const initForm = new FormData();
      initForm.append('artist', artistName);
      initForm.append('title', albumTitle);
      const cover = coverRef.current?.files?.[0];
      if (cover) initForm.append('cover', cover);

      const initRes = await fetch('/api/admin/album-upload', { method: 'POST', body: initForm });
      const initJson = await initRes.json();
      if (!initJson.ok) {
        setPhase('error');
        setError(initJson.error || 'Failed to create album.');
        setBusy(false);
        return;
      }

      const newAlbumId = String(initJson.albumId);
      const coverPath = typeof initJson.coverPath === 'string' ? initJson.coverPath : null;
      setAlbumId(newAlbumId);
      setAlbumSlug(typeof initJson.albumSlug === 'string' ? initJson.albumSlug : null);
      setPhase('uploading');

      const nextTracks = [...tracks];
      for (let i = 0; i < nextTracks.length; i++) {
        setCurrentIndex(i);
        setFileProgress(0);
        nextTracks[i] = { ...nextTracks[i], status: 'uploading', error: undefined };
        setTracks([...nextTracks]);

        const form = new FormData();
        form.append('file', nextTracks[i].file);
        form.append('artists', artistName);
        form.append('album_id', newAlbumId);
        form.append('title', titleFromFilename(nextTracks[i].name));
        if (coverPath) form.append('cover_path', coverPath);
        // Also send the album cover file on the first track when no path yet and cover was chosen
        // (server will fall back to album cover after init stored it).
        if (!coverPath && cover && i === 0) form.append('cover', cover);

        try {
          const res = await uploadWithProgress('/api/admin/upload', form, setFileProgress);
          if (!res.json.ok) {
            nextTracks[i] = {
              ...nextTracks[i],
              status: 'error',
              error: String(res.json.error || `Upload failed (HTTP ${res.status})`),
            };
          } else {
            nextTracks[i] = {
              ...nextTracks[i],
              status: 'done',
              trackId: typeof res.json.trackId === 'string' ? res.json.trackId : undefined,
            };
          }
        } catch (e) {
          nextTracks[i] = {
            ...nextTracks[i],
            status: 'error',
            error: e instanceof Error ? e.message : 'Network error',
          };
        }
        setTracks([...nextTracks]);
      }

      const failed = nextTracks.filter((t) => t.status === 'error').length;
      setPhase(failed === nextTracks.length ? 'error' : 'done');
      if (failed === nextTracks.length) {
        setError('All tracks failed to upload. The empty album was still created — you can delete it from Albums.');
      } else if (failed > 0) {
        setError(`${failed} of ${nextTracks.length} tracks failed. Successful tracks are already on the album.`);
      }
      router.refresh();
    } catch (e) {
      setPhase('error');
      setError(e instanceof Error ? e.message : 'Unexpected error');
    } finally {
      setBusy(false);
      setFileProgress(0);
    }
  };

  const inputCls =
    'w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]';

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <label className="mb-2 block text-sm font-medium">Album folder *</label>
        <p className="mb-2 text-xs text-[var(--text-dim)]">
          Choose a folder of MP3s. The folder name becomes the default album title; every MP3 is uploaded as a track in
          order. Tracks stay on the album only — they are not added to the homepage featured list unless you star them
          under Featured.
        </p>
        <input
          ref={folderRef}
          type="file"
          multiple
          // Chromium/WebKit folder picker
          {...({ webkitdirectory: '', directory: '' } as InputHTMLAttributes<HTMLInputElement>)}
          onChange={(e) => onFolderChange(e.target.files)}
          className="block w-full text-sm text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent)] file:px-4 file:py-2 file:text-sm file:text-[var(--accent-contrast)] hover:file:bg-[var(--accent-hover)]"
        />
        {folderLabel && (
          <p className="mt-2 text-xs text-[var(--text-dim)]">
            Folder: <span className="text-[var(--text)]">{folderLabel}</span> · {tracks.length} MP3
            {tracks.length === 1 ? '' : 's'}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Artist *</label>
          <input
            className={inputCls}
            list="album-upload-artists"
            value={artist}
            onChange={(e) => setArtist(e.target.value)}
            placeholder="Create new or pick existing"
            disabled={busy}
          />
          <datalist id="album-upload-artists">
            {artists.map((a) => (
              <option key={a.id} value={a.name} />
            ))}
          </datalist>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium">Album title *</label>
          <input
            className={inputCls}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Defaults to folder name"
            disabled={busy}
          />
        </div>
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <label className="mb-2 block text-sm font-medium">Album cover (optional)</label>
        <p className="mb-2 text-xs text-[var(--text-dim)]">
          Used for the album and as a fallback for tracks without embedded artwork.
        </p>
        <input
          ref={coverRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => setCoverName(e.target.files?.[0]?.name || null)}
          className="block w-full text-sm text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--surface)] file:px-4 file:py-2 file:text-sm hover:file:bg-[var(--bg-elev2)]"
        />
        {coverName && <p className="mt-1 text-xs text-[var(--text-dim)]">{coverName}</p>}
      </div>

      {tracks.length > 0 && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2">
            <h2 className="text-sm font-semibold">Tracks ({tracks.length})</h2>
            {(phase === 'uploading' || phase === 'done') && (
              <span className="text-xs text-[var(--text-muted)]">
                {doneCount} done{errorCount > 0 ? ` · ${errorCount} failed` : ''}
              </span>
            )}
          </div>
          <ul className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto">
            {tracks.map((t, i) => (
              <li key={`${t.name}-${i}`} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="w-6 tabular-nums text-[var(--text-dim)]">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="text-xs text-[var(--text-dim)]">
                    {formatBytes(t.size)}
                    {t.error ? ` · ${t.error}` : ''}
                  </p>
                </div>
                <span
                  className={
                    t.status === 'done'
                      ? 'text-xs text-[var(--success)]'
                      : t.status === 'error'
                        ? 'text-xs text-[var(--danger)]'
                        : t.status === 'uploading'
                          ? 'text-xs text-[var(--accent-light)]'
                          : 'text-xs text-[var(--text-dim)]'
                  }
                >
                  {t.status === 'uploading' && i === currentIndex ? `${fileProgress}%` : t.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {busy && phase === 'uploading' && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-[var(--text-muted)]">
            <span>
              Uploading track {currentIndex + 1} of {tracks.length}
            </span>
            <span>{fileProgress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--surface)]">
            <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${fileProgress}%` }} />
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface)]">
            <div
              className="h-full bg-[var(--accent-light)]/70 transition-all"
              style={{ width: `${tracks.length ? Math.round((doneCount / tracks.length) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}

      {phase === 'creating' && <p className="text-sm text-[var(--text-muted)]">Creating artist &amp; album…</p>}
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      {phase === 'done' && albumId && (
        <div className="rounded-md border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-3 py-2 text-sm">
          Album ready
          {albumSlug ? (
            <>
              {' '}
              —{' '}
              <a className="font-medium text-[var(--accent-light)] hover:underline" href={`/album/${albumSlug}`}>
                view album
              </a>
              {' · '}
              <a className="font-medium text-[var(--accent-light)] hover:underline" href={`/admin/albums/${albumId}`}>
                arrange tracks
              </a>
            </>
          ) : null}
        </div>
      )}

      <button
        onClick={submit}
        disabled={busy || tracks.length === 0}
        className="rounded-md bg-[var(--accent)] px-6 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        {busy
          ? phase === 'creating'
            ? 'Creating album…'
            : `Uploading… ${doneCount}/${tracks.length}`
          : `Upload album (${tracks.length || 0} tracks)`}
      </button>
    </div>
  );
}
