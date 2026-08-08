import { notFound } from 'next/navigation';
import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { CollectionArranger, type ArrangeTrack } from '@/components/admin/CollectionArranger';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Arrange playlist' };

export default async function AdminPlaylistArrangePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = await getAdminSite();
  const playlist = await query<{ id: string; title: string }>('SELECT id, title FROM playlists WHERE id=$1 AND site_id=$2', [id, site.id]);
  if (!playlist.rows[0]) notFound();

  const [members, library] = await Promise.all([
    query<ArrangeTrack>(
      `SELECT t.id, t.title, COALESCE(string_agg(a.name, ', ' ORDER BY ta.position), '') AS artists
       FROM playlist_tracks pt2
       JOIN tracks t ON t.id = pt2.track_id
       LEFT JOIN track_artists ta ON ta.track_id = t.id
       LEFT JOIN artists a ON a.id = ta.artist_id
       WHERE pt2.playlist_id = $1
       GROUP BY t.id, pt2.position ORDER BY pt2.position`,
      [id],
    ),
    query<ArrangeTrack>(
      `SELECT t.id, t.title, COALESCE(string_agg(a.name, ', ' ORDER BY ta.position), '') AS artists
       FROM tracks t
       LEFT JOIN track_artists ta ON ta.track_id = t.id
       LEFT JOIN artists a ON a.id = ta.artist_id
       WHERE t.site_id = $1
       GROUP BY t.id ORDER BY t.created_at DESC`,
      [site.id],
    ),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Arrange playlist</h1>
      <CollectionArranger
        kind="playlist"
        collectionId={id}
        collectionTitle={playlist.rows[0].title}
        initial={members.rows}
        library={library.rows}
      />
    </div>
  );
}
