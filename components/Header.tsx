import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { getActiveSite } from '@/lib/site';
import { getPublicImageUrl } from '@/lib/storage';
import { localBrandLogo } from '@/lib/branding';
import { LogoutButton } from './LogoutButton';

export async function Header() {
  const [user, site] = await Promise.all([getCurrentUser(), getActiveSite()]);
  // Fallback chain: uploaded site logo → bundled local mark → shared Freqdom mark.
  const logoUrl =
    getPublicImageUrl(site.theme_config.logo_path || null) ||
    localBrandLogo(site.slug) ||
    '/brand/logo-32.png';
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link
          href="/"
          className="site-brand flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--accent-light)]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt="" width={26} height={26} className="rounded-md" />
          <span className="whitespace-nowrap">{site.name} Player</span>
        </Link>
        <nav className="flex flex-1 items-center gap-4 text-sm">
          <Link href="/" className="text-[var(--text-muted)] hover:text-[var(--text)]">
            Home
          </Link>
          {site.slug === 'delayvector' && (
            <Link href="/listen" className="dv-listen-link text-[var(--accent-light)] hover:text-[var(--accent-hover)]">
              Listen
            </Link>
          )}
          <Link href="/search" className="text-[var(--text-muted)] hover:text-[var(--text)]">
            Search
          </Link>
          {user && (
            <Link href="/favourites" className="text-[var(--text-muted)] hover:text-[var(--text)]">
              Favourites
            </Link>
          )}
          {user?.role === 'admin' && (
            <Link href="/admin" className="text-[var(--accent-light)] hover:text-[var(--accent-hover)]">
              Admin
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-3">
          {user ? (
            <>
              <Link href="/account" className="max-w-[140px] truncate text-sm text-[var(--text-muted)] hover:text-[var(--text)]">
                {user.email}
              </Link>
              <LogoutButton />
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)]"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
