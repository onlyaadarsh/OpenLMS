import Link from 'next/link';
import { headers } from 'next/headers';
import { THEME_PRESETS, ThemePresetId } from '@openlms/theme';
import { ApiStatusBadge } from '@/components/ApiStatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isAppControlHost, normalizeHostname } from '@/lib/tenant-routing';

export default async function HomePage() {
  const headerList = await headers();
  const rawHost =
    headerList.get('x-forwarded-host') || headerList.get('host') || '';
  const hostname = normalizeHostname(rawHost);
  const rootDomain =
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    process.env.PLATFORM_BASE_DOMAIN ||
    'openlms.local';
  const isAppHost = isAppControlHost(hostname, rootDomain);

  const saasLandingUrl =
    process.env.NEXT_PUBLIC_SAAS_LANDING_URL ||
    `https://${rootDomain === 'openlms.local' ? 'classroot.in' : rootDomain}`;

  const apiDocsUrl =
    (process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ||
      'http://localhost:4000') + '/api';

  if (isAppHost) {
    return (
      <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
        <Card>
          <CardHeader className="space-y-2">
            <Badge variant="secondary" className="w-fit">
              ClassRoot App Console
            </Badge>
            <CardTitle className="font-heading text-3xl">
              Manage Your White-Label Academies
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Open your Workspace Console to switch between academies, check
              course &amp; HLS video limits, or upgrade to Pro / Platinum Vercel
              Edge hosting.
            </p>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/workspace">Open Workspace Console</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/onboarding">Create New Academy</Link>
            </Button>
            <Button asChild variant="ghost" size="lg">
              <Link href="/login">Sign In</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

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
                Open-Source Multi-Tenant White-Label LMS Showcase
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ApiStatusBadge />
            <Button asChild variant="outline" size="sm">
              <Link href="/login?mode=register">Try 1-Course Demo</Link>
            </Button>
            <Button asChild size="sm">
              <a href={saasLandingUrl} target="_blank" rel="noreferrer">
                Launch Live SaaS →
              </a>
            </Button>
          </div>
        </header>

        <section className="space-y-5">
          <Badge variant="secondary">
            Open-Source Showcase · Demo Mode (1 Course · 5 Videos · &lt; 100 MB)
          </Badge>
          <h2 className="max-w-3xl font-heading text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
            Build and white-label learning academies for every discipline.
          </h2>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            OpenLMS enables creators, coaching institutes, and organizations to
            run courses with adaptive HLS streaming, AI study tutor, custom
            domains, and multi-gateway checkout. Explore the interactive sandbox
            here, or deploy your production academy on ClassRoot.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild size="lg">
              <Link href="/login?mode=register">Try Live Sandbox Academy</Link>
            </Button>
            <Button asChild variant="secondary" size="lg">
              <a href={saasLandingUrl} target="_blank" rel="noreferrer">
                Launch Production Academy on ClassRoot
              </a>
            </Button>
            <Button asChild variant="outline" size="lg">
              <a href={apiDocsUrl} target="_blank" rel="noreferrer">
                API Swagger Docs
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
        OpenLMS Open-Source Showcase · Managed Cloud Hosting powered by ClassRoot
      </footer>
    </main>
  );
}
