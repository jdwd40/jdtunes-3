import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getAdminSite, getAllSites } from '@/lib/site';
import { setAdminSite } from '@/app/actions/admin';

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

  const [adminSite, sites] = await Promise.all([getAdminSite(), getAllSites()]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--bg-elev)] px-4 py-3">
        <span className="text-sm font-semibold text-[var(--accent-light)]">
          Editing site: <span className="uppercase">{adminSite.name}</span>
        </span>
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => (
            <form
              key={s.id}
              action={async () => {
                'use server';
                await setAdminSite(s.slug);
              }}
            >
              <button
                type="submit"
                disabled={s.id === adminSite.id}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  s.id === adminSite.id
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'border-[var(--border-light)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
                }`}
              >
                {s.name}
              </button>
            </form>
          ))}
        </div>
      </div>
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
