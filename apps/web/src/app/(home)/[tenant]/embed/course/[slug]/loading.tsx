export default function EmbedCourseWidgetLoading() {
  return (
    <div
      className="flex min-h-screen animate-pulse items-center justify-center bg-background p-4"
      aria-busy="true"
      aria-label="Loading course widget"
    >
      <div className="w-full max-w-xl space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <div className="h-5 w-20 rounded-full bg-muted" />
            <div className="h-5 w-14 rounded-full bg-muted/80" />
          </div>
          <div className="h-4 w-24 rounded bg-muted/60" />
        </div>
        <div className="h-6 w-3/4 rounded bg-muted" />
        <div className="h-4 w-full rounded bg-muted/60" />
        <div className="flex justify-between border-t border-border pt-4">
          <div className="h-4 w-28 rounded bg-muted/60" />
          <div className="h-8 w-28 rounded-md bg-muted" />
        </div>
      </div>
    </div>
  );
}
