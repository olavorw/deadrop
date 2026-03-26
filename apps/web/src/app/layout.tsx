import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'deadrop — zero-knowledge encrypted sharing',
  description: 'Share text and files with end-to-end encryption. Zero knowledge. Zero trust.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col bg-bg text-text antialiased">
        <nav className="border-b border-border px-6 py-4">
          <div className="mx-auto flex max-w-4xl items-center justify-between">
            <a href="/" className="text-lg font-bold tracking-tight text-accent">
              ▓ deadrop
            </a>
            <span className="hidden text-xs text-text-muted sm:inline">
              zero-knowledge encrypted sharing
            </span>
          </div>
        </nav>
        <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">{children}</main>
        <footer className="border-t border-border px-6 py-6 text-center text-xs text-text-muted">
          <span className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>zero-knowledge</span>
            <span className="text-border">·</span>
            <span>client-side encryption</span>
            <span className="text-border">·</span>
            <span>open source</span>
          </span>
        </footer>
      </body>
    </html>
  )
}
