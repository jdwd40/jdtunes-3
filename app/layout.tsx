import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { Toaster } from 'sonner';
import { Header } from '@/components/Header';
import { PlayerProvider } from '@/components/player/PlayerProvider';
import { PlayerBar } from '@/components/player/PlayerBar';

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

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:4201'),
  title: {
    default: 'Freqdom Player',
    template: '%s · Freqdom Player',
  },
  description: 'Freqdom Player — self-hosted music for original tracks, albums and curated playlists.',
  icons: {
    icon: '/favicon.ico',
    apple: '/brand/apple-touch-icon.png',
  },
  openGraph: {
    siteName: 'Freqdom Player',
    images: ['/brand/og.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}>
      <body className="flex min-h-full flex-col bg-[var(--bg)] text-[var(--text)]">
        <PlayerProvider>
          <Header />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-6">{children}</main>
          <PlayerBar />
          <Toaster position="top-center" richColors closeButton />
        </PlayerProvider>
      </body>
    </html>
  );
}
