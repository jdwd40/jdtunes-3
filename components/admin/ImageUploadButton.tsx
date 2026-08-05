'use client';

import { useRef, useState } from 'react';

/** Reusable admin image upload: posts to /api/admin/images and reports the object path. */
export function ImageUploadButton({
  onUploaded,
  currentUrl,
  label = 'Upload image',
}: {
  onUploaded: (objectPath: string, url: string) => void;
  currentUrl?: string | null;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(currentUrl || null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex items-center gap-3">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Preview" className="h-16 w-16 rounded object-cover" />
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setBusy(true);
          setError(null);
          const form = new FormData();
          form.append('file', file);
          const res = await fetch('/api/admin/images', { method: 'POST', body: form });
          const json = await res.json();
          setBusy(false);
          if (!json.ok) {
            setError(json.error || 'Upload failed');
            return;
          }
          setPreview(json.url);
          onUploaded(json.path, json.url);
          if (inputRef.current) inputRef.current.value = '';
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="rounded-md border border-[var(--border-light)] px-3 py-1.5 text-xs hover:border-[var(--accent)] disabled:opacity-50"
      >
        {busy ? 'Uploading…' : label}
      </button>
      {error && <span className="text-xs text-[var(--danger)]">{error}</span>}
    </div>
  );
}
