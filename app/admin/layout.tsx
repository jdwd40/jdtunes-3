import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/featured', label: 'Featured' },
  { href: '/admin/tracks', label: 'Tracks' },
  { href: '/admin/artists', label: 'Artists' },
  { href: '/admin/albums', label: 'Albums' },
  { href: '/admin/playlists', label: 'Playlists' },
  { href: '/admin/users', label: 'Users & Invites' },
  { href: '/admin/comments', label: 'Comments' },
  { href: '/admin/storage', label: 'Storage' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.role !== 'admin') redirect('/');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3">
        <span className="mr-2 text-sm font-bold uppercase tracking-wider text-[var(--accent-light)]">Admin</span>
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className="rounded-full border border-[var(--border)] px-3 py-1 text-xs text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text)]"
          >
            {n.label}
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}
