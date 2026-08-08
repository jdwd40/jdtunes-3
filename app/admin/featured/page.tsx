import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { FeaturedTracksManager, type FeaturedTrackRow } from '@/components/admin/FeaturedTracksManager';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Featured tracks' };

export default async function AdminFeaturedPage() {
  const site = await getAdminSite();
  const res = await query<
    FeaturedTrackRow & {
      artist_names: string;
      album_titles: string;
      feature_position: number | null;
      is_featured: boolean;
    }
  >(
    `SELECT t.id, t.title,
       COALESCE((
         SELECT string_agg(a.name, ', ' ORDER BY ta.position)
         FROM track_artists ta JOIN artists a ON a.id = ta.artist_id
         WHERE ta.track_id = t.id
       ), '') AS artist_names,
       COALESCE((
         SELECT string_agg(al.title, ', ' ORDER BY al.title)
         FROM album_tracks at JOIN albums al ON al.id = at.album_id
         WHERE at.track_id = t.id
       ), '') AS album_titles,
       hf.position AS feature_position,
       (hf.ref_id IS NOT NULL) AS is_featured
     FROM tracks t
     LEFT JOIN homepage_features hf ON hf.feature_type = 'track' AND hf.ref_id = t.id AND hf.site_id = t.site_id
     WHERE t.site_id = $1
     ORDER BY t.created_at DESC`,
    [site.id],
  );

  const tracks: FeaturedTrackRow[] = res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    artists: r.artist_names || '—',
    albums: r.album_titles || '',
    featured: r.is_featured,
    position: r.feature_position,
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Featured tracks</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Homepage spotlight list — independent from albums and album uploads.
        </p>
      </div>
      <FeaturedTracksManager tracks={tracks} />
    </div>
  );
}
