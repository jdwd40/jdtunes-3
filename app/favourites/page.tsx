import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getFavouriteTracks, toQueueTrack } from '@/lib/catalogue';
import { TrackRow, EmptyState } from '@/components/TrackCard';
import { PlayAllButton } from '@/components/TrackActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Favourites' };

export default async function FavouritesPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const tracks = await getFavouriteTracks(user.id);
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
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          {queue.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
