import React from 'react';

export type StudioSkeletonVariant =
  | 'dashboard'
  | 'table'
  | 'split'
  | 'tabs'
  | 'form';

export function StudioPageSkeleton({
  variant = 'dashboard',
}: {
  variant?: StudioSkeletonVariant;
}) {
  return (
    <div
      className="mx-auto max-w-6xl animate-pulse space-y-6"
      aria-busy="true"
      aria-label="Loading Studio content"
    >
      {/* Header placeholder */}
      <div className="flex flex-col justify-between gap-4 border-b border-border/60 pb-4 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-muted" />
          <div className="h-4 w-80 max-w-full rounded-md bg-muted/70" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-md bg-muted" />
          <div className="h-9 w-32 rounded-md bg-muted/80" />
        </div>
      </div>

      {variant === 'dashboard' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl border border-border bg-card p-5"
              >
                <div className="h-3.5 w-24 rounded bg-muted" />
                <div className="mt-4 h-7 w-16 rounded bg-muted/80" />
              </div>
            ))}
          </div>
          <div className="space-y-3 rounded-xl border border-border bg-card p-6">
            <div className="h-5 w-44 rounded bg-muted" />
            <div className="h-14 rounded-lg bg-muted/50" />
            <div className="h-14 rounded-lg bg-muted/50" />
            <div className="h-14 rounded-lg bg-muted/40" />
          </div>
        </>
      ) : null}

      {variant === 'table' ? (
        <div className="space-y-4 rounded-xl border border-border bg-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="h-5 w-40 rounded bg-muted" />
            <div className="h-9 w-64 rounded-md bg-muted/70" />
          </div>
          <div className="space-y-2.5 pt-2">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="h-12 w-full rounded-lg bg-muted/50" />
            ))}
          </div>
        </div>
      ) : null}

      {variant === 'split' ? (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-5">
            <div className="h-12 rounded-xl border border-border bg-card" />
            <div className="h-[460px] rounded-xl border border-border bg-card p-4">
              <div className="grid grid-cols-4 gap-2">
                <div className="h-8 rounded bg-muted" />
                <div className="h-8 rounded bg-muted/70" />
                <div className="h-8 rounded bg-muted/70" />
                <div className="h-8 rounded bg-muted/70" />
              </div>
              <div className="mt-5 space-y-3">
                <div className="h-10 rounded bg-muted/60" />
                <div className="h-10 rounded bg-muted/60" />
                <div className="h-28 rounded bg-muted/50" />
                <div className="h-28 rounded bg-muted/40" />
              </div>
            </div>
          </div>
          <div className="xl:col-span-7">
            <div className="h-[528px] rounded-xl border border-border bg-card p-4">
              <div className="h-full w-full rounded-lg bg-muted/40" />
            </div>
          </div>
        </div>
      ) : null}

      {variant === 'tabs' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="h-9 w-32 rounded-md bg-muted" />
            <div className="h-9 w-28 rounded-md bg-muted/70" />
            <div className="h-9 w-28 rounded-md bg-muted/70" />
          </div>
          <div className="space-y-4 rounded-xl border border-border bg-card p-6">
            <div className="h-5 w-48 rounded bg-muted" />
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="h-16 rounded-lg bg-muted/60" />
              <div className="h-16 rounded-lg bg-muted/60" />
              <div className="h-16 rounded-lg bg-muted/60" />
            </div>
            <div className="h-44 rounded-lg bg-muted/40" />
          </div>
        </div>
      ) : null}

      {variant === 'form' ? (
        <div className="space-y-6">
          <div className="space-y-4 rounded-xl border border-border bg-card p-6">
            <div className="h-5 w-44 rounded bg-muted" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-12 rounded-md bg-muted/60" />
              <div className="h-12 rounded-md bg-muted/60" />
              <div className="h-12 rounded-md bg-muted/50" />
              <div className="h-12 rounded-md bg-muted/50" />
            </div>
            <div className="h-9 w-36 rounded-md bg-muted" />
          </div>
          <div className="h-44 rounded-xl border border-border bg-card p-6">
            <div className="h-5 w-40 rounded bg-muted" />
            <div className="mt-4 h-20 rounded-lg bg-muted/40" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function StorefrontPageSkeleton({
  variant = 'catalog',
}: {
  variant?: 'catalog' | 'detail' | 'profile' | 'home';
}) {
  if (variant === 'home') {
    return (
      <div
        className="mx-auto max-w-6xl animate-pulse space-y-10 px-6 py-10"
        aria-busy="true"
        aria-label="Loading academy page"
      >
        {/* Hero Banner Placeholder */}
        <div className="grid gap-8 rounded-2xl border border-border bg-card p-6 sm:p-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="h-5 w-32 rounded-full bg-muted" />
            <div className="h-10 w-5/6 rounded-lg bg-muted" />
            <div className="h-4 w-full rounded bg-muted/70" />
            <div className="h-4 w-3/4 rounded bg-muted/60" />
            <div className="flex gap-3 pt-2">
              <div className="h-10 w-36 rounded-md bg-muted" />
              <div className="h-10 w-32 rounded-md bg-muted/70" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="h-56 w-full rounded-xl bg-muted/60" />
          </div>
        </div>

        {/* Highlights Row Placeholder */}
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-border bg-card p-5"
            >
              <div className="h-4 w-28 rounded bg-muted" />
              <div className="mt-3 h-3 w-full rounded bg-muted/60" />
              <div className="mt-2 h-3 w-2/3 rounded bg-muted/50" />
            </div>
          ))}
        </div>

        {/* Featured Catalog Grid Placeholder */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-72 rounded-xl border border-border bg-card p-4"
            >
              <div className="h-36 rounded-lg bg-muted/60" />
              <div className="mt-4 h-5 w-3/4 rounded bg-muted" />
              <div className="mt-2 h-4 w-1/2 rounded bg-muted/70" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="mx-auto max-w-6xl animate-pulse space-y-6 px-6 py-10"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="space-y-2">
        <div className="h-7 w-64 rounded-lg bg-muted" />
        <div className="h-4 w-96 max-w-full rounded bg-muted/70" />
      </div>

      {variant === 'catalog' ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-72 rounded-xl border border-border bg-card p-4"
            >
              <div className="h-36 rounded-lg bg-muted/60" />
              <div className="mt-4 h-5 w-3/4 rounded bg-muted" />
              <div className="mt-2 h-4 w-1/2 rounded bg-muted/70" />
            </div>
          ))}
        </div>
      ) : variant === 'detail' ? (
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="h-48 rounded-xl bg-muted/60" />
            <div className="h-64 rounded-xl border border-border bg-card" />
          </div>
          <div className="h-80 rounded-xl border border-border bg-card" />
        </div>
      ) : (
        <div className="h-80 rounded-xl border border-border bg-card" />
      )}
    </div>
  );
}

export function TenantShellSkeleton() {
  return (
    <div
      className="flex min-h-screen flex-col bg-background text-foreground"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      <header className="border-b border-border/80 bg-background">
        <div className="mx-auto flex h-16 max-w-6xl animate-pulse items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-muted" />
            <div className="h-5 w-32 rounded bg-muted" />
          </div>
          <div className="hidden items-center gap-4 md:flex">
            <div className="h-4 w-16 rounded bg-muted/70" />
            <div className="h-4 w-20 rounded bg-muted/70" />
            <div className="h-4 w-16 rounded bg-muted/70" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-muted" />
            <div className="h-8 w-20 rounded-md bg-muted/80" />
          </div>
        </div>
      </header>
      <main className="flex-1">
        <StorefrontPageSkeleton variant="home" />
      </main>
    </div>
  );
}
