import { query } from '@/lib/db';
import { getPublicImageUrl } from '@/lib/storage';
import { getAdminSite } from '@/lib/site';
import { ArtistManager, type AdminArtistRow } from '@/components/admin/ArtistManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Artists' };

export default async function AdminArtistsPage() {
  const site = await getAdminSite();
  const res = await query<{
    id: string;
    name: string;
    slug: string;
    bio: string | null;
    image_path: string | null;
    track_count: string;
    featured: boolean;
  }>(
    `SELECT a.*,
       (SELECT COUNT(*)::text FROM track_artists ta WHERE ta.artist_id = a.id) AS track_count,
       EXISTS (SELECT 1 FROM homepage_features hf WHERE hf.feature_type='artist' AND hf.ref_id=a.id) AS featured
     FROM artists a WHERE a.site_id = $1 ORDER BY a.name`,
    [site.id],
  );
  const artists: AdminArtistRow[] = res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    bio: r.bio,
    image_url: getPublicImageUrl(r.image_path),
    track_count: parseInt(r.track_count, 10),
    featured: r.featured,
  }));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Artists</h1>
      <ArtistManager artists={artists} />
    </div>
  );
}
