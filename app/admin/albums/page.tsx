import { query } from '@/lib/db';
import Link from 'next/link';
import { getPublicImageUrl } from '@/lib/storage';
import { getAdminSite } from '@/lib/site';
import { CollectionManager, type AdminCollectionRow } from '@/components/admin/CollectionManager';
import { FeaturedAlbumPicker } from '@/components/admin/FeaturedAlbumPicker';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Albums' };

export default async function AdminAlbumsPage() {
  const site = await getAdminSite();
  const res = await query<{
    id: string;
    title: string;
    slug: string;
    cover_path: string | null;
    track_count: string;
    featured: boolean;
  }>(
    `SELECT a.id, a.title, a.slug, a.cover_path,
       (SELECT COUNT(*)::text FROM album_tracks at WHERE at.album_id = a.id) AS track_count,
       EXISTS (SELECT 1 FROM homepage_features hf WHERE hf.feature_type='album' AND hf.ref_id=a.id) AS featured
     FROM albums a WHERE a.site_id = $1 ORDER BY a.position, a.title`,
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

  // Current featured-album setting for this site (issue #14). The join guarantees a
  // stale pointer (album deleted with the FK setting the pointer NULL) reads as unset.
  const featured = await query<{ album_id: string | null; title: string | null }>(
    `SELECT fa.album_id, a.title
     FROM site_featured_albums fa LEFT JOIN albums a ON a.id = fa.album_id
     WHERE fa.site_id = $1`,
    [site.id],
  );
  const featuredRow = featured.rows[0];
  const featuredId = featuredRow?.album_id ?? null;
  const featuredTitle = featuredId ? (featuredRow?.title ?? null) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Albums</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Drag or use arrows to reorder. Open the arrange view to manage track membership and order.
          </p>
        </div>
        <Link
          href="/admin/albums/upload"
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
        >
          + Upload album
        </Link>
      </div>
      <FeaturedAlbumPicker
        albums={items.map((i) => ({ id: i.id, title: i.title }))}
        currentId={featuredId}
        currentTitle={featuredTitle}
      />
      <CollectionManager kind="album" items={items} />
    </div>
  );
}
