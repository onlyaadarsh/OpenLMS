import React from 'react';

export default function LearnCourseLoading() {
  return (
    <div
      className="flex min-h-screen flex-col bg-background animate-pulse"
      aria-busy="true"
      aria-label="Loading course player"
    >
      <div className="border-b border-border px-5 py-3">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-md bg-muted" />
            <div className="h-5 w-56 rounded-md bg-muted" />
          </div>
          <div className="h-7 w-24 rounded-full bg-muted" />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 gap-5 px-5 py-5">
        <div className="hidden w-[272px] shrink-0 space-y-3 lg:block">
          <div className="h-36 rounded-lg bg-muted/60" />
          <div className="h-36 rounded-lg bg-muted/50" />
        </div>
        <div className="flex-1 space-y-4">
          <div className="h-64 rounded-2xl bg-muted/60" />
          <div className="h-40 rounded-xl bg-muted/40" />
        </div>
      </div>
    </div>
  );
}
