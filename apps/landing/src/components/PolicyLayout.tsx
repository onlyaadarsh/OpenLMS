import Link from 'next/link';
import type { ReactNode } from 'react';

export function PolicyLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-slate-50 to-white">
      <header className="border-b border-slate-200/80 bg-white/90">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5 text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-extrabold text-white">
              CR
            </span>
            <span className="text-base font-bold tracking-tight">ClassRoot</span>
          </Link>
          <Link
            href="/pricing"
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            View pricing
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12 sm:py-16">
        <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            {title}
          </h1>
          <div className="mt-8 space-y-7 text-sm leading-7 text-slate-700">
            {children}
          </div>
          <p className="mt-10 border-t border-slate-100 pt-6 text-sm text-slate-600">
            BILLIONLOGIC LAB · ClassRoot ·{' '}
            <a
              className="font-medium text-indigo-600 hover:underline"
              href="mailto:contact@billionlogic.com"
            >
              contact@billionlogic.com
            </a>
          </p>
        </article>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-6">
        <nav
          aria-label="Policy links"
          className="mx-auto flex max-w-4xl flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500"
        >
          <Link href="/" className="hover:text-slate-800">
            Home
          </Link>
          <Link href="/pricing" className="hover:text-slate-800">
            Products &amp; Pricing
          </Link>
          <Link href="/contact" className="hover:text-slate-800">
            Contact Us
          </Link>
          <Link href="/terms" className="hover:text-slate-800">
            Terms &amp; Conditions
          </Link>
          <Link href="/refunds" className="hover:text-slate-800">
            Refunds &amp; Cancellations
          </Link>
        </nav>
      </footer>
    </div>
  );
}
