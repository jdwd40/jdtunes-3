import Link from 'next/link';
import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { TrackAdminList, type AdminTrackRow } from '@/components/admin/TrackAdminList';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Tracks' };

export default async function AdminTracksPage() {
  const site = await getAdminSite();
  const res = await query<AdminTrackRow & { artist_names: string }>(
    `SELECT t.id, t.title, t.play_count, t.favourite_count, t.download_count,
       COALESCE(string_agg(a.name, ', ' ORDER BY ta.position), '') AS artist_names,
       EXISTS (SELECT 1 FROM homepage_features hf WHERE hf.feature_type='track' AND hf.ref_id=t.id) AS featured
     FROM tracks t
     LEFT JOIN track_artists ta ON ta.track_id = t.id
     LEFT JOIN artists a ON a.id = ta.artist_id
     WHERE t.site_id = $1
     GROUP BY t.id ORDER BY t.created_at DESC`,
    [site.id],
  );
  const tracks: AdminTrackRow[] = res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    artists: r.artist_names || '—',
    play_count: r.play_count,
    favourite_count: r.favourite_count,
    download_count: r.download_count,
    featured: r.featured,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Tracks</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Library catalogue. Star = homepage featured only. Trash = permanent delete (also removes from albums).
            Manage the featured list separately under{' '}
            <Link href="/admin/featured" className="text-[var(--accent-light)] hover:underline">
              Featured
            </Link>
            .
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/admin/featured"
            className="rounded-md border border-[var(--border-light)] px-4 py-2 text-sm font-medium hover:border-[var(--accent)]"
          >
            Featured list
          </Link>
          <Link
            href="/admin/albums/upload"
            className="rounded-md border border-[var(--border-light)] px-4 py-2 text-sm font-medium hover:border-[var(--accent)]"
          >
            + Upload album
          </Link>
          <Link href="/admin/tracks/new" className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]">
            + Upload track
          </Link>
        </div>
      </div>
      <TrackAdminList tracks={tracks} />
    </div>
  );
}
