import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { Toaster } from 'sonner';
import { Header } from '@/components/Header';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { PlayerBar } from '@/components/player/PlayerBar';
import { getActiveSite } from '@/lib/site';
import { getPublicImageUrl } from '@/lib/storage';
import { dvPrePaintScript } from '@/lib/delayvector-state';
import { DelayVectorDial } from '@/components/DelayVectorDial';
import { DelayVectorSignalLock } from '@/components/DelayVectorSignalLock';
import type { SiteThemeConfig } from '@/lib/types';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
});

export async function generateMetadata(): Promise<Metadata> {
  const site = await getActiveSite();
  const siteTitle = `${site.name} Player`;
  const favicon = getPublicImageUrl(site.theme_config.favicon_path || null);
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:4201'),
    title: {
      default: siteTitle,
      template: `%s · ${siteTitle}`,
    },
    description:
      site.description || `${siteTitle} — self-hosted music for original tracks, albums and curated playlists.`,
    icons: {
      icon: favicon || '/favicon.ico',
      apple: '/brand/apple-touch-icon.png',
    },
    openGraph: {
      siteName: siteTitle,
      images: ['/brand/og.png'],
    },
  };
}

const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;

/** CSS var overrides for the active site's theme_config; empty for sites (like Freqdom) with no colour config. */
function themeStyle(theme: SiteThemeConfig): string | null {
  const entries: [string, string | undefined][] = [
    ['--accent', theme.accent],
    ['--accent-hover', theme.accent_hover],
    ['--accent-light', theme.accent_light],
    ['--accent-contrast', theme.accent_contrast],
    ['--bg', theme.bg],
    ['--bg-elev', theme.bg_elev],
    ['--bg-elev2', theme.bg_elev2],
  ];
  const valid = entries.filter((e): e is [string, string] => !!e[1] && HEX_COLOR.test(e[1]));
  if (valid.length === 0) return null;
  return `:root{${valid.map(([k, v]) => `${k}:${v}`).join(';')}}`;
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const site = await getActiveSite();
  const style = themeStyle(site.theme_config);
  return (
    <html
      lang="en"
      data-site={site.slug}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="flex min-h-full flex-col bg-[var(--bg)] text-[var(--text)]">
        {style && <style dangerouslySetInnerHTML={{ __html: style }} />}
        {site.slug === 'delayvector' && (
          // Restore the dial/flash state before first paint so the skin never
          // flashes the wrong side of the night. Delay Vector only.
          <script dangerouslySetInnerHTML={{ __html: dvPrePaintScript() }} />
        )}
        <PlayerProvider>
          <Header />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-6">{children}</main>
          <PlayerBar />
          {site.slug === 'delayvector' && <DelayVectorDial />}
          {site.slug === 'delayvector' && <DelayVectorSignalLock />}
          <Toaster position="top-center" richColors closeButton />
        </PlayerProvider>
      </body>
    </html>
  );
}
