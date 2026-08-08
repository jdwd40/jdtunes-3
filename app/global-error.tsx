'use client';

import './globals.css';

// Global error UI must define its own <html>/<body> — it replaces the root layout when a root
// (or deeper, uncaught) error occurs. It must not depend on request-scoped data (headers/DB),
// so it can't reuse the multisite-aware root layout; static Freqdom-default styling only.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="flex min-h-full flex-col items-center justify-center bg-[#0f0f11] px-4 text-center text-[#f5f5f5]">
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-sm text-[#a1a1aa]">Please try again.</p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-4 rounded-full bg-[#25f2a4] px-4 py-1.5 text-sm font-medium text-[#06281a] hover:bg-[#5df7ba]"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
