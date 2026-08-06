import Link from 'next/link';
import type { QueueTrack } from '@/lib/catalogue';
import { PlayTrackButton } from './TrackActions';

export function TrackCard({
  track,
  subtitle,
  list,
  index,
}: {
  track: QueueTrack;
  subtitle?: string;
  /** Optional list context so the card continues into the rest of the list. */
  list?: QueueTrack[];
  index?: number;
}) {
  return (
    <div className="group relative rounded-xl border border-[var(--border)] bg-[var(--bg-elev)] p-3 transition hover:-translate-y-0.5 hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]">
      <Link href={`/track/${track.id}`} className="block">
        <div className="relative mb-3 aspect-square overflow-hidden rounded-lg bg-[var(--surface)]">
          {track.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={track.imageUrl}
              alt={`${track.title} cover`}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-3xl text-[var(--text-dim)]">♪</div>
          )}
          <div className="absolute bottom-2 right-2 transition sm:translate-y-1 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:focus-within:translate-y-0 sm:focus-within:opacity-100">
            <PlayTrackButton track={track} list={list} index={index} className="h-10 w-10 shadow-lg" />
          </div>
        </div>
        <h3 className="truncate text-sm font-semibold">{track.title}</h3>
        <p className="truncate text-xs text-[var(--text-muted)]">
          {subtitle || track.artists.map((a) => a.name).join(', ') || 'Unknown Artist'}
        </p>
      </Link>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border-light)] bg-[var(--bg-elev)] px-6 py-12 text-center">
      <p className="text-lg font-medium text-[var(--text-muted)]">{title}</p>
      {hint && <p className="mt-1 text-sm text-[var(--text-dim)]">{hint}</p>}
    </div>
  );
}
