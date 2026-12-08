import Link from 'next/link';
import { THEME_PRESETS, ThemePresetId } from '@openlms/theme';
import { ApiStatusBadge } from '@/components/ApiStatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function HomePage() {
  const apiDocsUrl =
    (process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ||
      'http://localhost:4000') + '/api';

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-14">
      <div className="space-y-12">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground">
              OL
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">OpenLMS</h1>
              <p className="text-xs text-muted-foreground">
                Open-Source Multi-Tenant White-Label LMS
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ApiStatusBadge />
            <Button asChild size="sm">
              <Link href="/onboarding">Launch an Academy</Link>
            </Button>
          </div>
        </header>

        <section className="space-y-5">
          <Badge variant="secondary">Customization-First LMS Platform</Badge>
          <h2 className="max-w-3xl font-heading text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
            Build and white-label learning academies for every discipline.
          </h2>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            OpenLMS enables creators, coaching institutes, and organizations to
            run courses across management, finance, compliance, design, or
            engineering with runtime CSS theming, WCAG contrast guardrails, and
            isolated tenant routing.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild size="lg">
              <Link href="/onboarding">Create Your Workspace</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <a href={apiDocsUrl} target="_blank" rel="noreferrer">
                Open API Swagger Docs
              </a>
            </Button>
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="font-heading text-xl font-semibold text-foreground">
            Included Theme &amp; Domain Presets
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(THEME_PRESETS) as ThemePresetId[]).map((presetId) => {
              const preset = THEME_PRESETS[presetId];
              return (
                <Card key={presetId}>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">{preset.label}</CardTitle>
                      <span
                        className="h-4 w-4 rounded-full border border-border"
                        style={{
                          backgroundColor: `hsl(${preset.lightPrimary})`,
                        }}
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs text-muted-foreground">
                      {preset.description}
                    </p>
                    <p className="mt-3 font-mono text-[11px] text-foreground">
                      {preset.headingFont} / {preset.bodyFont}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </div>

      <footer className="mt-16 border-t border-border pt-6 text-xs text-muted-foreground">
        OpenLMS Monorepo · Next.js 15 + Tailwind CSS + Radix UI + NestJS + MongoDB + Redis
      </footer>
    </main>
  );
}
