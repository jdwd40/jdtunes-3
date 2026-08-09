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
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-3 sm:gap-4 sm:px-4">
        <Link
          href="/"
          className="site-brand flex min-w-0 flex-1 items-center gap-2 text-lg font-bold tracking-tight text-[var(--accent-light)] sm:flex-none"
        >
          <span className="flex min-w-0 items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt="" width={26} height={26} className="shrink-0 rounded-md" />
            <span className="truncate">{site.name} Player</span>
          </span>
        </Link>
        <nav className="flex shrink-0 items-center gap-2 text-sm sm:flex-1 sm:gap-4">
          <Link href="/" className="hidden text-[var(--text-muted)] hover:text-[var(--text)] sm:inline">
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
            <Link href="/favourites" className="hidden text-[var(--text-muted)] hover:text-[var(--text)] sm:inline">
              Favourites
            </Link>
          )}
          {user?.role === 'admin' && (
            <Link href="/admin" className="hidden text-[var(--accent-light)] hover:text-[var(--accent-hover)] sm:inline">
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
              className="rounded-full bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] sm:px-4 sm:text-sm"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
