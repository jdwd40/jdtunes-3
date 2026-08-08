import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getFavouriteTracks, toQueueTrack } from '@/lib/catalogue';
import { getActiveSite } from '@/lib/site';
import { EmptyState } from '@/components/TrackCard';
import { TrackList } from '@/components/TrackList';
import { PlayAllButton } from '@/components/TrackActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Favourites' };

export default async function FavouritesPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const site = await getActiveSite();
  const tracks = await getFavouriteTracks(site.id, user.id);
  const queue = tracks.map(toQueueTrack);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Your favourites</h1>
        {queue.length > 0 && <PlayAllButton tracks={queue} label="Play favourites" />}
      </div>
      {tracks.length === 0 ? (
        <EmptyState title="No favourites yet" hint="Tap the heart on any track to save it here." />
      ) : (
        <TrackList tracks={queue} />
      )}
    </div>
  );
}
