import Link from 'next/link';
import { query } from '@/lib/db';
import { getAdminSite } from '@/lib/site';
import { getStorageUsageBytes, STORAGE_BUDGET_BYTES, STORAGE_CRIT_BYTES, STORAGE_WARN_BYTES } from '@/lib/storage';
import { formatBytes } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin dashboard' };

export default async function AdminDashboard() {
  const site = await getAdminSite();
  const [tracks, artists, albums, playlists, users, plays, favs, downloads, openReports, recent, usage] = await Promise.all([
    query<{ n: string }>('SELECT COUNT(*)::text AS n FROM tracks WHERE site_id = $1', [site.id]),
    query<{ n: string }>('SELECT COUNT(*)::text AS n FROM artists WHERE site_id = $1', [site.id]),
    query<{ n: string }>('SELECT COUNT(*)::text AS n FROM albums WHERE site_id = $1', [site.id]),
    query<{ n: string }>('SELECT COUNT(*)::text AS n FROM playlists WHERE site_id = $1', [site.id]),
    query<{ n: string }>('SELECT COUNT(*)::text AS n FROM profiles'),
    query<{ n: string }>('SELECT COALESCE(SUM(play_count),0)::text AS n FROM tracks WHERE site_id = $1', [site.id]),
    query<{ n: string }>('SELECT COALESCE(SUM(favourite_count),0)::text AS n FROM tracks WHERE site_id = $1', [site.id]),
    query<{ n: string }>('SELECT COALESCE(SUM(download_count),0)::text AS n FROM tracks WHERE site_id = $1', [site.id]),
    query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM comment_reports r
       JOIN comments c ON c.id = r.comment_id JOIN tracks t ON t.id = c.track_id
       WHERE r.resolved_at IS NULL AND t.site_id = $1`,
      [site.id],
    ),
    query<{ event_type: string; occurred_at: string; title: string }>(
      `SELECT e.event_type, e.occurred_at, t.title FROM engagement_events e JOIN tracks t ON t.id = e.track_id
       WHERE t.site_id = $1
       ORDER BY e.occurred_at DESC LIMIT 15`,
      [site.id],
    ),
    getStorageUsageBytes(),
  ]);

  const cards = [
    { label: 'Tracks', value: tracks.rows[0].n, href: '/admin/tracks' },
    { label: 'Artists', value: artists.rows[0].n, href: '/admin/artists' },
    { label: 'Albums', value: albums.rows[0].n, href: '/admin/albums' },
    { label: 'Playlists', value: playlists.rows[0].n, href: '/admin/playlists' },
    { label: 'Users', value: users.rows[0].n, href: '/admin/users' },
    { label: 'Total plays', value: plays.rows[0].n },
    { label: 'Favourites', value: favs.rows[0].n },
    { label: 'Downloads', value: downloads.rows[0].n },
    { label: 'Open reports', value: openReports.rows[0].n, href: '/admin/comments' },
  ];

  const pct = Math.min(100, (usage / STORAGE_BUDGET_BYTES) * 100);
  const storageState = usage >= STORAGE_CRIT_BYTES ? 'danger' : usage >= STORAGE_WARN_BYTES ? 'warning' : 'ok';

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <div className="flex gap-2">
          <Link
            href="/admin/albums/upload"
            className="rounded-md border border-[var(--border-light)] px-4 py-2 text-sm font-medium text-[var(--text)] hover:border-[var(--accent)]"
          >
            + Upload album
          </Link>
          <Link
            href="/admin/tracks/new"
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
          >
            + Upload track
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((c) => {
          const inner = (
            <>
              <p className="text-2xl font-bold tabular-nums">{c.value}</p>
              <p className="text-xs text-[var(--text-muted)]">{c.label}</p>
            </>
          );
          return c.href ? (
            <Link key={c.label} href={c.href} className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4 hover:border-[var(--accent)]">
              {inner}
            </Link>
          ) : (
            <div key={c.label} className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
              {inner}
            </div>
          );
        })}
      </div>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Storage</h2>
          <span
            className={`text-sm ${
              storageState === 'danger' ? 'text-[var(--danger)]' : storageState === 'warning' ? 'text-[var(--warning)]' : 'text-[var(--text-muted)]'
            }`}
          >
            {formatBytes(usage)} of {formatBytes(STORAGE_BUDGET_BYTES)} ({pct.toFixed(2)}%)
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[var(--surface)]">
          <div
            className={`h-full ${storageState === 'danger' ? 'bg-[var(--danger)]' : storageState === 'warning' ? 'bg-[var(--warning)]' : 'bg-[var(--accent)]'}`}
            style={{ width: `${Math.max(1, pct)}%` }}
          />
        </div>
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <h2 className="mb-3 text-lg font-semibold">Recent activity</h2>
        {recent.rows.length === 0 ? (
          <p className="text-sm text-[var(--text-dim)]">No activity yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {recent.rows.map((r, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span>
                  <span className="capitalize text-[var(--accent-light)]">{r.event_type}</span> — {r.title}
                </span>
                <span className="text-xs text-[var(--text-dim)]">{new Date(r.occurred_at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
