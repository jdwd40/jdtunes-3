import { notFound } from 'next/navigation';
import { getTrackById } from '@/lib/catalogue';
import { getPublicImageUrl } from '@/lib/storage';
import { getAdminSite } from '@/lib/site';
import { TrackEditForm } from '@/components/admin/TrackEditForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin · Edit track' };

export default async function AdminTrackEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = await getAdminSite();
  const track = await getTrackById(site.id, id);
  if (!track) notFound();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Edit track</h1>
      <TrackEditForm
        track={{
          id: track.id,
          title: track.title,
          genre: track.genre,
          description: track.description,
          lyrics: track.lyrics,
          youtube_id: track.youtube_id,
          artistsCsv: track.artists.map((a) => a.name).join(', '),
          imageUrl: getPublicImageUrl(track.image_path),
          play_count: track.play_count,
          favourite_count: track.favourite_count,
          download_count: track.download_count,
        }}
      />
    </div>
  );
}
