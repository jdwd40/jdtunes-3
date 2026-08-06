'use client';

import { useState, useTransition, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { acceptInviteAction } from '@/app/actions/auth';

function AcceptInviteForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const res = await acceptInviteAction(email, token, password);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          router.push('/');
          router.refresh();
        });
      }}
    >
      <input
        type="email"
        required
        placeholder="Invited email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
      />
      <input
        type="text"
        required
        placeholder="Invite token"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 font-mono text-sm outline-none focus:border-[var(--accent)]"
      />
      <input
        type="password"
        required
        minLength={8}
        autoComplete="new-password"
        placeholder="Choose a password (min 8 chars)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-elev)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
      />
      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        {pending ? 'Creating account…' : 'Accept invite & create account'}
      </button>
    </form>
  );
}

export default function AcceptInvitePage() {
  return (
    <div className="mx-auto max-w-sm space-y-6 pt-10">
      <h1 className="text-2xl font-bold">Accept invitation</h1>
      <p className="text-sm text-[var(--text-muted)]">Paste the invite token you were given and choose a password.</p>
      <Suspense>
        <AcceptInviteForm />
      </Suspense>
    </div>
  );
}
