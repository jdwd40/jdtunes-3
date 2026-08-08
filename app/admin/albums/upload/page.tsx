import Link from 'next/link';
import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { AlbumUploadForm } from '@/components/admin/AlbumUploadForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Upload album' };

export default async function AdminAlbumUploadPage() {
  const site = await getAdminSite();
  const artists = await query<{ id: string; name: string }>('SELECT id, name FROM artists WHERE site_id = $1 ORDER BY name', [site.id]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Upload album</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Pick a folder of MP3s — creates the artist (if needed), an album named after the folder, and one track per
            song. Album tracks are <strong className="text-[var(--text)]">not</strong> auto-featured on the homepage;
            manage the homepage spotlight under{' '}
            <Link href="/admin/featured" className="text-[var(--accent-light)] hover:underline">
              Featured
            </Link>
            .
          </p>
        </div>
        <Link
          href="/admin/albums"
          className="rounded-md border border-[var(--border-light)] px-3 py-1.5 text-sm text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text)]"
        >
          ← Albums
        </Link>
      </div>
      <AlbumUploadForm artists={artists.rows} />
    </div>
  );
}
