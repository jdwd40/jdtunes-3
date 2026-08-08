import { notFound } from 'next/navigation';
import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { CollectionArranger, type ArrangeTrack } from '@/components/admin/CollectionArranger';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Arrange album' };

const TRACK_LIST_SQL = `
  SELECT t.id, t.title, COALESCE(string_agg(a.name, ', ' ORDER BY ta.position), '') AS artists
  FROM tracks t
  LEFT JOIN track_artists ta ON ta.track_id = t.id
  LEFT JOIN artists a ON a.id = ta.artist_id
  WHERE t.site_id = $1
  GROUP BY t.id ORDER BY t.created_at DESC
`;

export default async function AdminAlbumArrangePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = await getAdminSite();
  const album = await query<{ id: string; title: string }>('SELECT id, title FROM albums WHERE id=$1 AND site_id=$2', [id, site.id]);
  if (!album.rows[0]) notFound();

  const [members, library] = await Promise.all([
    query<ArrangeTrack>(
      `SELECT t.id, t.title, COALESCE(string_agg(a.name, ', ' ORDER BY ta.position), '') AS artists
       FROM album_tracks at2
       JOIN tracks t ON t.id = at2.track_id
       LEFT JOIN track_artists ta ON ta.track_id = t.id
       LEFT JOIN artists a ON a.id = ta.artist_id
       WHERE at2.album_id = $1
       GROUP BY t.id, at2.position ORDER BY at2.position`,
      [id],
    ),
    query<ArrangeTrack>(TRACK_LIST_SQL, [site.id]),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Arrange album</h1>
      <CollectionArranger
        kind="album"
        collectionId={id}
        collectionTitle={album.rows[0].title}
        initial={members.rows}
        library={library.rows}
      />
    </div>
  );
}
