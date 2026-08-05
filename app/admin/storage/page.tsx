import { getStorageUsageBytes, STORAGE_BUDGET_BYTES, STORAGE_CRIT_BYTES, STORAGE_WARN_BYTES } from '@/lib/storage';
import { query } from '@/lib/db';
import { formatBytes } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Storage' };

export default async function StoragePage() {
  const [usage, largest] = await Promise.all([
    getStorageUsageBytes(),
    query<{ title: string; file_size_bytes: string }>(
      'SELECT title, file_size_bytes::text FROM tracks ORDER BY file_size_bytes DESC LIMIT 20',
    ),
  ]);
  const pct = Math.min(100, (usage / STORAGE_BUDGET_BYTES) * 100);
  const state = usage >= STORAGE_CRIT_BYTES ? 'danger' : usage >= STORAGE_WARN_BYTES ? 'warning' : 'ok';

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Storage status</h1>
      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <p className={`mb-2 text-lg ${state === 'danger' ? 'text-[var(--danger)]' : state === 'warning' ? 'text-[var(--warning)]' : ''}`}>
          {formatBytes(usage)} used of {formatBytes(STORAGE_BUDGET_BYTES)} budget
        </p>
        <div className="h-3 overflow-hidden rounded-full bg-[var(--surface)]">
          <div
            className={`h-full ${state === 'danger' ? 'bg-[var(--danger)]' : state === 'warning' ? 'bg-[var(--warning)]' : 'bg-[var(--accent)]'}`}
            style={{ width: `${Math.max(1, pct)}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-[var(--text-dim)]">Warnings at {formatBytes(STORAGE_WARN_BYTES)} and {formatBytes(STORAGE_CRIT_BYTES)}.</p>
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <h2 className="mb-3 text-lg font-semibold">Largest tracks</h2>
        {largest.rows.length === 0 ? (
          <p className="text-sm text-[var(--text-dim)]">No tracks stored.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {largest.rows.map((r, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span className="truncate">{r.title}</span>
                <span className="text-[var(--text-muted)]">{formatBytes(parseInt(r.file_size_bytes, 10))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
