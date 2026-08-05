import Link from 'next/link';
import type { QueueTrack } from '@/lib/catalogue';
import { PlayTrackButton } from './TrackActions';

export function TrackCard({ track, subtitle }: { track: QueueTrack; subtitle?: string }) {
  return (
    <div className="group relative rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-3 transition hover:border-[var(--border-light)] hover:bg-[var(--bg-elev2)]">
      <Link href={`/track/${track.id}`} className="block">
        <div className="relative mb-3 aspect-square overflow-hidden rounded-md bg-[var(--surface)]">
          {track.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={track.imageUrl} alt={`${track.title} cover`} className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full items-center justify-center text-3xl text-[var(--text-dim)]">♪</div>
          )}
          <div className="absolute bottom-2 right-2 opacity-0 transition group-hover:opacity-100">
            <PlayTrackButton track={track} className="h-10 w-10 shadow-lg" />
          </div>
        </div>
        <h3 className="truncate text-sm font-medium">{track.title}</h3>
        <p className="truncate text-xs text-[var(--text-muted)]">
          {subtitle || track.artists.map((a) => a.name).join(', ') || 'Unknown Artist'}
        </p>
      </Link>
    </div>
  );
}

export function TrackRow({ track, index }: { track: QueueTrack; index?: number }) {
  return (
    <div className="group flex items-center gap-3 rounded-md px-2 py-2 hover:bg-[var(--bg-elev2)]">
      {index !== undefined && <span className="w-6 text-right text-sm tabular-nums text-[var(--text-dim)]">{index + 1}</span>}
      {track.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.imageUrl} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" />
      ) : (
        <div className="h-10 w-10 rounded bg-[var(--surface)]" />
      )}
      <div className="min-w-0 flex-1">
        <Link href={`/track/${track.id}`} className="block truncate text-sm font-medium hover:text-[var(--accent-hover)]">
          {track.title}
        </Link>
        <span className="block truncate text-xs text-[var(--text-muted)]">
          {track.artists.map((a) => (
            <Link key={a.slug} href={`/artist/${a.slug}`} className="hover:text-[var(--accent-hover)] hover:underline">
              {a.name}
            </Link>
          ))}
        </span>
      </div>
      <PlayTrackButton track={track} className="h-8 w-8 opacity-0 transition group-hover:opacity-100" size={14} />
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-dashed border-[var(--border-light)] bg-[var(--bg-elev)] px-6 py-10 text-center">
      <p className="text-lg font-medium text-[var(--text-muted)]">{title}</p>
      {hint && <p className="mt-1 text-sm text-[var(--text-dim)]">{hint}</p>}
    </div>
  );
}
