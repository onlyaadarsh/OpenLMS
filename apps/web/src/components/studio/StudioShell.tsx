'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Award,
  BookOpen,
  ChevronDown,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Globe,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Palette,
  Plug,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { isTopPlanTier, TenantRole } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/user-avatar';
import { ThemeModeToggle } from '@/components/tenant/SiteChrome';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { VideoUploadQueueProvider } from '@/components/studio/videos/VideoUploadQueueProvider';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import { logoutSession } from '@/lib/client/auth-session';
import { withBasePath } from '@/lib/client/tenant-client';
import { isAppControlHost, isPlatformRootHost } from '@/lib/tenant-routing';
import {
  getSaasPricingUrl,
  resolveWorkspaceConsoleUrl,
  useTenantUsage,
} from '@/lib/client/tenant-usage';
import { cn } from '@/lib/utils';

export function StudioShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    tenant,
    theme,
    basePath,
    actor,
    actorLoading,
    isStudioAdmin,
    refreshActor,
  } = useTenantContext();
  const { t } = useTenantCopy();
  const {
    usageSummary,
    enforced: saasPlansEnabled,
    customDomainsEnabled,
    videoStorageUsedBytes,
    videoStorageMaxBytes,
    videoStorageRemainingBytes,
    videoStorageLimitReached,
    planLabel,
    refreshUsage,
  } = useTenantUsage(tenant.slug);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [workspaceUrl, setWorkspaceUrl] = useState('/workspace');
  const [liveAcademyUrl, setLiveAcademyUrl] = useState(
    withBasePath(basePath, '/'),
  );

  useEffect(() => {
    setWorkspaceUrl(resolveWorkspaceConsoleUrl({ basePath }));
    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1');
    if (isLocalHost) {
      setLiveAcademyUrl(withBasePath(basePath, '/'));
      return;
    }
    const rootDomain = (process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'classroot.in')
      .trim()
      .toLowerCase()
      .split(':')[0];
    const candidateHost = (tenant.host || '').trim().toLowerCase();
    const targetHost =
      candidateHost &&
      !isAppControlHost(candidateHost, rootDomain) &&
      !isPlatformRootHost(candidateHost, rootDomain)
        ? candidateHost
        : `${tenant.slug}.${rootDomain}`;
    const protocol =
      targetHost.endsWith('.local') || targetHost.includes('localhost')
        ? 'http'
        : 'https';
    setLiveAcademyUrl(`${protocol}://${targetHost}`);
  }, [basePath, tenant.host, tenant.slug]);
  const isInternalWorkspaceUrl = workspaceUrl.startsWith('/');

  const isProgramsRoute =
    pathname?.startsWith(withBasePath(basePath, '/studio/courses')) ||
    pathname?.startsWith(withBasePath(basePath, '/studio/programs'));
  const isPaymentsRoute = pathname?.startsWith(
    withBasePath(basePath, '/studio/payments'),
  );

  const [programsOpen, setProgramsOpen] = useState(true);
  const [paymentsOpen, setPaymentsOpen] = useState(true);

  const isActive = (href: string, exact: boolean) => {
    const full = withBasePath(basePath, href);
    if (exact) return pathname === full;
    if (
      href === '/studio/courses' &&
      pathname === withBasePath(basePath, '/studio/courses/new')
    ) {
      return false;
    }
    return pathname?.startsWith(full);
  };

  const singleNavLink = (
    href: string,
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    exact = false,
  ) => {
    const active = isActive(href, exact);
    return (
      <Link
        key={href}
        href={withBasePath(basePath, href)}
        onClick={() => setMobileNavOpen(false)}
        className={cn(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          active
            ? 'bg-primary text-primary-foreground shadow-sm'
            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
      </Link>
    );
  };

  const handleSignOut = async () => {
    await logoutSession(tenant.slug);
    await refreshActor();
    router.push(withBasePath(basePath, '/login'));
  };

  useEffect(() => {
    if (actorLoading) return;
    if (actor && isStudioAdmin) return;
    const rawPath = pathname || '/studio';
    const subPath =
      basePath && rawPath.startsWith(basePath)
        ? rawPath.slice(basePath.length) || '/studio'
        : rawPath;
    const search =
      typeof window !== 'undefined' ? window.location.search : '';
    const reason = actor && !isStudioAdmin ? '&reason=unauthorized' : '';
    router.replace(
      withBasePath(
        basePath,
        `/login?next=${encodeURIComponent(`${subPath}${search}`)}${reason}`,
      ),
    );
  }, [actorLoading, actor, isStudioAdmin, basePath, pathname, router]);

  if (actorLoading || !actor || !isStudioAdmin) {
    return (
      <div className="flex min-h-screen bg-muted/20 text-foreground">
        <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:sticky lg:top-0 lg:block lg:h-screen">
          <div className="animate-pulse space-y-4 p-4">
            <div className="h-10 rounded-lg bg-muted" />
            <div className="space-y-2 pt-4">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-8 rounded-md bg-muted/60" />
              ))}
            </div>
          </div>
        </aside>
        <main className="flex-1 p-6 lg:p-8">
          <StudioPageSkeleton variant="dashboard" />
        </main>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={withBasePath(basePath, '/studio')}
            className="flex min-w-0 flex-1 items-center gap-2.5"
          >
            {theme.branding.logoLightUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={theme.branding.logoLightUrl}
                alt={theme.branding.brandName || tenant.name}
                className="h-8 w-8 shrink-0 rounded-lg border border-border bg-background object-contain p-0.5"
              />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <GraduationCap className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">
                {theme.branding.brandName || tenant.name}
              </p>
              <p className="text-[11px] text-muted-foreground">Admin Studio</p>
            </div>
          </Link>
          {saasPlansEnabled &&
          !isTopPlanTier(usageSummary?.plan, usageSummary?.entitlements) ? (
            <a
              href={getSaasPricingUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
              title="View your current plan and upgrade options"
            >
              <Sparkles className="h-3 w-3" />
              Upgrade
            </a>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        <nav aria-label="Studio navigation" className="space-y-0.5">
          {singleNavLink('/studio', 'Overview', LayoutDashboard, true)}

          {/* Programs Submenu */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setProgramsOpen((prev) => !prev)}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isProgramsRoute
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <span className="flex items-center gap-3">
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>Programs</span>
              </span>
              {programsOpen ? (
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 opacity-70" />
              )}
            </button>
            {programsOpen ? (
              <div className="ml-4 space-y-0.5 border-l border-border pl-2.5">
                <Link
                  href={withBasePath(basePath, '/studio/courses')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/courses', false)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  {t('course.plural', 'Courses')}
                </Link>
                <Link
                  href={withBasePath(basePath, '/studio/programs/curriculum')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/programs/curriculum', false)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  Curriculum Builder
                </Link>
                <Link
                  href={withBasePath(basePath, '/studio/programs/videos')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/programs/videos', false)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  Video Library
                </Link>
              </div>
            ) : null}
          </div>

          {singleNavLink('/studio/certificates', 'Certificates', Award)}
          {singleNavLink('/studio/emails', 'Emails', Mail)}

          {/* Payments Submenu */}
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setPaymentsOpen((prev) => !prev)}
              className={cn(
                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isPaymentsRoute
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <span className="flex items-center gap-3">
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>Payments</span>
              </span>
              {paymentsOpen ? (
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 opacity-70" />
              )}
            </button>
            {paymentsOpen ? (
              <div className="ml-4 space-y-0.5 border-l border-border pl-2.5">
                <Link
                  href={withBasePath(basePath, '/studio/payments')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/payments', true)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  Gateways
                </Link>
                <Link
                  href={withBasePath(basePath, '/studio/payments/routing')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/payments/routing', false)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  Routing
                </Link>
                <Link
                  href={withBasePath(basePath, '/studio/payments/coupons')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/payments/coupons', false)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  Coupons
                </Link>
                <Link
                  href={withBasePath(basePath, '/studio/payments/orders')}
                  onClick={() => setMobileNavOpen(false)}
                  className={cn(
                    'block rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    isActive('/studio/payments/orders', false)
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                >
                  Orders
                </Link>
              </div>
            ) : null}
          </div>

          {singleNavLink('/studio/theme', 'Brand', Palette)}
          {customDomainsEnabled
            ? singleNavLink('/studio/domains', 'Domains', Globe)
            : null}
          {singleNavLink('/studio/ai', 'AI Providers', Sparkles)}
          {singleNavLink('/studio/integrations', 'Integrations', Plug)}
          {singleNavLink('/studio/settings', 'Settings', Settings)}
        </nav>
      </div>

      <div className="shrink-0 space-y-0.5 border-t border-border/60 px-3 py-2">
        {isInternalWorkspaceUrl ? (
          <Link
            href={workspaceUrl}
            onClick={() => setMobileNavOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>All Workspaces</span>
          </Link>
        ) : (
          <a
            href={workspaceUrl}
            className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>All Workspaces</span>
          </a>
        )}
        <a
          href={liveAcademyUrl}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span>View Live Academy</span>
        </a>
      </div>

      <div className="shrink-0 border-t border-border bg-card px-3 py-2">
        <div className="flex items-center justify-between gap-2 px-1 py-1">
          <Link
            href={withBasePath(basePath, '/studio/settings#profile')}
            onClick={() => setMobileNavOpen(false)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-0.5 transition-colors hover:text-primary"
          >
            <UserAvatar
              src={actor.profilePictureUrl}
              name={[actor.firstName, actor.lastName].filter(Boolean).join(' ').trim()}
              email={actor.email}
              alt={actor.firstName || 'Profile'}
              textClassName="text-[11px]"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">
                {actor.firstName
                  ? `${actor.firstName} ${actor.lastName || ''}`.trim()
                  : 'Workspace Member'}
              </p>
              <div className="mt-0.5 flex items-center justify-between gap-1.5">
                <p className="truncate text-[10px] text-muted-foreground">
                  {(() => {
                    const labels: string[] = [];
                    if (actor.isSuperAdmin) labels.push('Super Admin');
                    for (const role of actor.roles || []) {
                      if (
                        role === TenantRole.TENANT_OWNER ||
                        role === TenantRole.TENANT_ADMIN
                      ) {
                        labels.push('Admin');
                      } else if (role === TenantRole.INSTRUCTOR) {
                        labels.push('Instructor');
                      } else if (role === TenantRole.REVIEWER) {
                        labels.push('Reviewer');
                      } else if (role === TenantRole.LEARNER) {
                        labels.push('Learner');
                      }
                    }
                    const unique = Array.from(new Set(labels));
                    return unique.length ? unique.join(' · ') : 'Member';
                  })()}
                </p>
                {saasPlansEnabled && planLabel ? (
                  <Badge
                    variant={planLabel === 'Free' ? 'secondary' : 'default'}
                    className="h-4 shrink-0 px-1.5 text-[9px] font-semibold leading-none"
                  >
                    {planLabel}
                  </Badge>
                ) : null}
              </div>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-0.5">
            <ThemeModeToggle />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <VideoUploadQueueProvider
      tenantSlug={tenant.slug}
      basePath={basePath}
      videoUsage={{
        enforced: saasPlansEnabled,
        videoStorageUsedBytes,
        videoStorageMaxBytes,
        videoStorageRemainingBytes,
        videoStorageLimitReached,
        planLabel,
        refreshUsage,
      }}
    >
      <div className="flex min-h-screen bg-muted/20 text-foreground">
      {/* Desktop persistent left sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-hidden">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileNavOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-border bg-card shadow-xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close studio menu"
              className="absolute right-3 top-4 rounded-md p-1 text-muted-foreground hover:bg-accent"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border bg-card px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="inline-flex items-center gap-2 text-sm font-medium text-foreground"
            aria-label="Open studio navigation"
          >
            <Menu className="h-5 w-5" />
            <span>Admin Studio</span>
          </button>
          <div className="flex items-center gap-3">
            {isInternalWorkspaceUrl ? (
              <Link
                href={workspaceUrl}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Workspaces
              </Link>
            ) : (
              <a
                href={workspaceUrl}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Workspaces
              </a>
            )}
            <Link
              href={withBasePath(basePath, '/')}
              className="text-xs font-medium text-primary"
            >
              Live Site ↗
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8">
          <Suspense fallback={<StudioPageSkeleton />}>{children}</Suspense>
        </main>
      </div>
    </div>
    </VideoUploadQueueProvider>
  );
}
