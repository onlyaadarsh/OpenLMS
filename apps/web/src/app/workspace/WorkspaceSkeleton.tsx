export function WorkspaceSkeleton() {
    return (
        <div className="min-h-screen bg-muted/30">
            <div className="h-16 border-b border-border bg-background/90" />
            <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
                <div className="animate-pulse space-y-6">
                    <div className="flex items-center justify-between gap-4">
                        <div className="space-y-2">
                            <div className="h-8 w-56 rounded-lg bg-muted" />
                            <div className="h-4 w-80 rounded-md bg-muted/70" />
                        </div>
                        <div className="h-10 w-36 rounded-lg bg-muted" />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                        {[0, 1, 2].map((i) => (
                            <div
                                key={i}
                                className="h-24 rounded-xl border border-border bg-card"
                            />
                        ))}
                    </div>
                    <div className="grid gap-5 md:grid-cols-2">
                        {[0, 1].map((i) => (
                            <div
                                key={i}
                                className="h-60 rounded-xl border border-border bg-card"
                            />
                        ))}
                    </div>
                </div>
            </main>
        </div>
    );
}