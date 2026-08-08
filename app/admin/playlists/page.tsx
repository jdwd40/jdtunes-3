import { query } from '@/lib/db';
import { getPublicImageUrl } from '@/lib/storage';
import { getAdminSite } from '@/lib/site';
import { CollectionManager, type AdminCollectionRow } from '@/components/admin/CollectionManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Playlists' };

export default async function AdminPlaylistsPage() {
  const site = await getAdminSite();
  const res = await query<{
    id: string;
    title: string;
    slug: string;
    cover_path: string | null;
    track_count: string;
    featured: boolean;
  }>(
    `SELECT p.id, p.title, p.slug, p.cover_path,
       (SELECT COUNT(*)::text FROM playlist_tracks pt WHERE pt.playlist_id = p.id) AS track_count,
       EXISTS (SELECT 1 FROM homepage_features hf WHERE hf.feature_type='playlist' AND hf.ref_id=p.id) AS featured
     FROM playlists p WHERE p.site_id = $1 ORDER BY p.position, p.title`,
    [site.id],
  );
  const items: AdminCollectionRow[] = res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    slug: r.slug,
    cover_url: getPublicImageUrl(r.cover_path),
    track_count: parseInt(r.track_count, 10),
    featured: r.featured,
  }));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Playlists</h1>
      <p className="text-sm text-[var(--text-muted)]">Public curated playlists. Drag or use arrows to reorder.</p>
      <CollectionManager kind="playlist" items={items} />
    </div>
  );
}
