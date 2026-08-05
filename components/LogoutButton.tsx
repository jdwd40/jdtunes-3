'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { logoutAction } from '@/app/actions/auth';

export function LogoutButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await logoutAction();
          router.refresh();
        })
      }
      className="text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
    >
      {pending ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
