import type { ReactNode } from 'react';

/**
 * Shared content wrapper for policy & support pages (`/contact`, `/terms`, `/refunds`).
 * Header and footer are rendered consistently by `SiteShellProvider` in `src/app/layout.tsx`.
 */
export function PolicyLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-4xl px-5 py-12 sm:px-6 sm:py-16">
      <article className="hero-enter rounded-2xl border border-line bg-surface p-6 shadow-card-soft sm:p-10">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink-950">
          {title}
        </h1>
        <div className="mt-8 space-y-7 text-sm leading-7 text-ink-700">
          {children}
        </div>
      </article>
    </main>
  );
}
