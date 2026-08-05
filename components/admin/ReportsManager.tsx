'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { resolveReportAction } from '@/app/actions/admin';

export interface AdminReportRow {
  id: string;
  comment_id: string;
  reason: string | null;
  created_at: string;
  reporter_email: string | null;
  comment_body: string;
  comment_author: string | null;
  track_id: string;
  track_title: string;
}

export function ReportsManager({ reports }: { reports: AdminReportRow[] }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const resolve = (id: string, action: 'restore' | 'delete') =>
    startTransition(async () => {
      const res = await resolveReportAction(id, action);
      if (!res.ok) toast.error(res.error);
      else toast.success(action === 'delete' ? 'Comment deleted.' : 'Comment restored.');
      router.refresh();
    });

  return (
    <div className="space-y-3">
      {reports.length === 0 ? (
        <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] px-4 py-6 text-center text-sm text-[var(--text-dim)]">
          No open reports. Reported comments are hidden from the public until you restore or delete them here.
        </p>
      ) : (
        reports.map((r) => (
          <div key={r.id} className="rounded-lg border border-[var(--warning)]/40 bg-[var(--bg-elev)] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-dim)]">
              <span>
                On <a href={`/track/${r.track_id}`} className="text-[var(--accent-light)] hover:underline">{r.track_title}</a> by{' '}
                {r.comment_author || 'unknown'} · reported by {r.reporter_email || 'unknown'} · {new Date(r.created_at).toLocaleString()}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={pending}
                  onClick={() => resolve(r.id, 'restore')}
                  className="rounded-md border border-[var(--success)] px-3 py-1 text-xs text-[var(--success)] hover:bg-[var(--success)] hover:text-black"
                >
                  Restore
                </button>
                <button
                  disabled={pending}
                  onClick={() => {
                    if (confirm('Permanently delete this comment?')) resolve(r.id, 'delete');
                  }}
                  className="rounded-md border border-[var(--danger)] px-3 py-1 text-xs text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white"
                >
                  Delete
                </button>
              </div>
            </div>
            <p className="whitespace-pre-wrap text-sm">{r.comment_body}</p>
            {r.reason && <p className="mt-2 text-xs text-[var(--warning)]">Reason: {r.reason}</p>}
          </div>
        ))
      )}
    </div>
  );
}
