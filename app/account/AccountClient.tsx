'use client';

import { useSyncExternalStore, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { getHistory } from '@/components/player/PlayerProvider';
import type { QueueTrack } from '@/lib/catalogue';
import { deleteAccountAction } from '@/app/actions/social';

interface Entry {
  track: QueueTrack;
  at: number;
}

const subscribe = () => () => {};

export function AccountClient({ email, role }: { email: string; role: string }) {
  const history = useSyncExternalStore<Entry[]>(subscribe, getHistory, () => []);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <h2 className="mb-1 text-lg font-semibold">Account</h2>
        <p className="text-sm text-[var(--text-muted)]">
          {email} · {role}
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Listening history (this device)</h2>
        {history.length === 0 ? (
          <p className="text-sm text-[var(--text-dim)]">Nothing played yet on this device.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
            {history.map((h) => (
              <li key={h.at} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <a href={`/track/${h.track.id}`} className="block truncate text-sm font-medium hover:text-[var(--accent-hover)]">
                    {h.track.title}
                  </a>
                  <span className="text-xs text-[var(--text-dim)]">
                    {h.track.artists.map((a) => a.name).join(', ')} · {new Date(h.at).toLocaleString()}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-[var(--text-dim)]">Stored only in this browser; clearing site data removes it.</p>
      </section>

      {role !== 'admin' && (
        <section className="rounded-lg border border-[var(--danger)]/40 bg-[var(--bg-elev)] p-4">
          <h2 className="mb-1 text-lg font-semibold text-[var(--danger)]">Danger zone</h2>
          <p className="mb-3 text-sm text-[var(--text-muted)]">
            Deleting your account removes your favourites and anonymises your comments immediately. This cannot be undone.
          </p>
          <button
            disabled={pending}
            onClick={() => {
              if (!confirm('Really delete your account? This is permanent.')) return;
              startTransition(async () => {
                const res = await deleteAccountAction();
                if (!res.ok) {
                  toast.error(res.error);
                  return;
                }
                toast.success('Account deleted.');
                router.push('/');
                router.refresh();
              });
            }}
            className="rounded-md border border-[var(--danger)] px-4 py-1.5 text-sm text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white disabled:opacity-50"
          >
            Delete my account
          </button>
        </section>
      )}
    </div>
  );
}
