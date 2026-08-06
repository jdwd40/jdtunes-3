'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  createInvitationAction,
  createUserAction,
  setUserDisabledAction,
  resetUserPasswordAction,
  deleteInvitationAction,
} from '@/app/actions/admin';

export interface AdminUserRow {
  id: string;
  email: string;
  role: string;
  disabled_at: string | null;
  created_at: string;
}

export interface AdminInviteRow {
  id: string;
  email: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export function UsersManager({ users, invites }: { users: AdminUserRow[]; invites: AdminInviteRow[] }) {
  const [inviteEmail, setInviteEmail] = useState('');
  const [newToken, setNewToken] = useState<string | null>(null);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const inputCls =
    'rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]';

  return (
    <div className="space-y-8">
      <section className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <h2 className="text-lg font-semibold">Invite a listener</h2>
        <div className="flex flex-wrap gap-2">
          <input className={inputCls} type="email" placeholder="Email to invite" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} />
          <button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const res = await createInvitationAction(inviteEmail);
                if (!res.ok) {
                  toast.error(res.error || 'Failed');
                  return;
                }
                setNewToken(res.token || null);
                setInviteEmail('');
                toast.success('Invitation created — share the token below.');
                router.refresh();
              })
            }
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            Create invite
          </button>
        </div>
        {newToken && (
          <div className="rounded-md border border-[var(--success)]/50 bg-[var(--bg)] p-3">
            <p className="mb-1 text-xs text-[var(--text-muted)]">
              Share this single-use token with the invitee (shown once). They redeem it at /accept-invite:
            </p>
            <code className="block break-all font-mono text-sm text-[var(--success)]">{newToken}</code>
          </div>
        )}
        <p className="text-xs text-[var(--text-dim)]">Invites expire after 7 days. No email is sent automatically in this deployment.</p>
      </section>

      <section className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg-elev)] p-4">
        <h2 className="text-lg font-semibold">Create account manually</h2>
        <div className="flex flex-wrap gap-2">
          <input className={inputCls} type="email" placeholder="Email" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} />
          <input
            className={inputCls}
            type="text"
            placeholder="Temporary password (min 8)"
            value={newUserPassword}
            onChange={(e) => setNewUserPassword(e.target.value)}
          />
          <button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const res = await createUserAction(newUserEmail, newUserPassword);
                if (!res.ok) {
                  toast.error(res.error);
                  return;
                }
                toast.success('User created.');
                setNewUserEmail('');
                setNewUserPassword('');
                router.refresh();
              })
            }
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            Create user
          </button>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Users ({users.length})</h2>
        <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <span className="text-sm font-medium">{u.email}</span>
                <span className="ml-2 text-xs text-[var(--text-dim)]">
                  {u.role}
                  {u.disabled_at && <span className="ml-1 text-[var(--danger)]">· disabled</span>}
                </span>
              </div>
              {u.role !== 'admin' && (
                <>
                  <button
                    disabled={pending}
                    onClick={() => {
                      const pw = prompt(`New password for ${u.email} (min 8 chars):`);
                      if (!pw) return;
                      startTransition(async () => {
                        const res = await resetUserPasswordAction(u.id, pw);
                        if (!res.ok) toast.error(res.error);
                        else toast.success('Password reset.');
                      });
                    }}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--accent-hover)]"
                  >
                    Reset password
                  </button>
                  <button
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await setUserDisabledAction(u.id, !u.disabled_at);
                        if (!res.ok) toast.error(res.error);
                        router.refresh();
                      })
                    }
                    className={`text-xs ${u.disabled_at ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}
                  >
                    {u.disabled_at ? 'Re-enable' : 'Disable'}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Invitations ({invites.length})</h2>
        <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-elev)]">
          {invites.length === 0 && <li className="px-4 py-4 text-center text-sm text-[var(--text-dim)]">No invitations.</li>}
          {invites.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="flex-1 truncate">{i.email}</span>
              <span className="text-xs text-[var(--text-dim)]">
                {i.used_at ? `used ${new Date(i.used_at).toLocaleDateString()}` : `expires ${new Date(i.expires_at).toLocaleDateString()}`}
              </span>
              {!i.used_at && (
                <button
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      await deleteInvitationAction(i.id);
                      router.refresh();
                    })
                  }
                  className="text-xs text-[var(--danger)]"
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
