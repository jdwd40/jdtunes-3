import { getAllAlbums } from '@/lib/catalogue';
import { getAdminSite } from '@/lib/site';
import { UploadForm } from '@/components/admin/UploadForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Upload track' };

export default async function AdminUploadPage() {
  const site = await getAdminSite();
  const albums = await getAllAlbums(site.id);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Upload track</h1>
      <p className="text-sm text-[var(--text-muted)]">
        Metadata (title, artist, duration) is read from the MP3 automatically; anything you enter here overrides it. The track
        publishes immediately.
      </p>
      <UploadForm albums={albums.map((a) => ({ id: a.id, title: a.title }))} />
    </div>
  );
}
