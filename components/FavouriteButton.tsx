'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { toggleFavouriteAction } from '@/app/actions/social';

export function FavouriteButton({
  trackId,
  initialFavourited,
  initialCount,
  signedIn,
}: {
  trackId: string;
  initialFavourited: boolean;
  initialCount: number;
  signedIn: boolean;
}) {
  const [favourited, setFavourited] = useState(initialFavourited);
  const [count, setCount] = useState(initialCount);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <button
      disabled={pending}
      onClick={() => {
        if (!signedIn) {
          toast.info('Sign in to favourite tracks.');
          return;
        }
        startTransition(async () => {
          const res = await toggleFavouriteAction(trackId);
          if (!res.ok) {
            toast.error(res.error || 'Failed');
            return;
          }
          setFavourited(!!res.favourited);
          setCount((c) => c + (res.favourited ? 1 : -1));
          router.refresh();
        });
      }}
      aria-label={favourited ? 'Remove from favourites' : 'Add to favourites'}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
        favourited
          ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent-light)]'
          : 'border-[var(--border-light)] text-[var(--text-muted)] hover:text-[var(--text)]'
      }`}
    >
      <Heart size={15} fill={favourited ? 'currentColor' : 'none'} />
      <span className="tabular-nums">{count}</span>
    </button>
  );
}
