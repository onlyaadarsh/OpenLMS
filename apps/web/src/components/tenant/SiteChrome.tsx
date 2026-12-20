'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  GraduationCap,
  LayoutDashboard,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { getPlanEntitlements, ThemeModePolicy } from '@openlms/types';
import { Button } from '@/components/ui/button';
import { StorefrontPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { UserProfileMenu } from '@/components/tenant/UserProfileMenu';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import { logoutSession } from '@/lib/client/auth-session';
import { withBasePath } from '@/lib/client/tenant-client';

export function ThemeModeToggle() {
  const { theme } = useTenantContext();
  const [isDark, setIsDark] = useState(theme.defaultMode === 'dark');

  useEffect(() => {
    const root = document.documentElement;
    if (theme.modePolicy === ThemeModePolicy.LIGHT_ONLY) {
      root.classList.remove('dark');
      setIsDark(false);
      return;
    }

    const saved = window.localStorage.getItem('openlms-color-mode');
    const prefersSystemDark = window.matchMedia(
      '(prefers-color-scheme: dark)',
    ).matches;
    const prefersDark =
      saved === 'dark' ||
      (!saved &&
        (theme.modePolicy === ThemeModePolicy.DARK_ONLY
          ? prefersSystemDark
          : theme.defaultMode === 'dark' ||
            (theme.defaultMode === 'system' && prefersSystemDark)));

    root.classList.toggle('dark', prefersDark);
    setIsDark(prefersDark);
  }, [theme.modePolicy, theme.defaultMode]);

  if (theme.modePolicy === ThemeModePolicy.LIGHT_ONLY) {
    return null;
  }

  const toggle = () => {
    const currentlyDark = document.documentElement.classList.contains('dark');
    const next = !currentlyDark;
    document.documentElement.classList.toggle('dark', next);
    window.localStorage.setItem('openlms-color-mode', next ? 'dark' : 'light');
    setIsDark(next);
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

export function StorefrontFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStandaloneFrame =
    pathname?.includes('/studio') ||
    pathname?.includes('/embed/') ||
    /\/learn(\/|$)/.test(pathname || '');

  if (isStandaloneFrame) {
    return <>{children}</>;
  }

  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Suspense fallback={<StorefrontPageSkeleton variant="home" />}>
          {children}
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}

export function SiteHeader() {
  const router = useRouter();
  const { tenant, theme, basePath, actor, isStudioAdmin, refreshActor } =
    useTenantContext();
  const { t } = useTenantCopy();
  const [mobileOpen, setMobileOpen] = useState(false);

  const { navigation, branding, components } = theme;
  const centered = navigation.logoPlacement === 'center';

  const handleSignOut = async () => {
    await logoutSession(tenant.slug);
    await refreshActor();
    router.push(withBasePath(basePath, '/'));
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      {navigation.announcementBanner?.enabled &&
      navigation.announcementBanner.text ? (
        <div className="bg-primary px-4 py-1.5 text-center text-xs font-medium text-primary-foreground">
          {navigation.announcementBanner.href ? (
            <Link
              href={withBasePath(basePath, navigation.announcementBanner.href)}
              className="underline-offset-2 hover:underline"
            >
              {navigation.announcementBanner.text}
            </Link>
          ) : (
            navigation.announcementBanner.text
          )}
        </div>
      ) : null}

      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        <div className={centered ? 'flex flex-1 items-center gap-6' : 'flex items-center gap-3'}>
          <Link
            href={withBasePath(basePath, '/')}
            className="flex items-center gap-2.5 text-foreground transition-opacity hover:opacity-90"
          >
            {branding.logoLightUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.logoLightUrl}
                alt={branding.brandName}
                className="h-8 w-auto object-contain"
              />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
                <GraduationCap className="h-5 w-5" />
              </span>
            )}
            <span className="font-heading text-base font-bold tracking-tight">
              {branding.brandName || tenant.name}
            </span>
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 md:flex"
        >
          <Link
            href={withBasePath(basePath, '/courses')}
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {t('course.plural', 'Courses')}
          </Link>

          {actor ? (
            <Link
              href={withBasePath(basePath, '/my-learning')}
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              My Learning
            </Link>
          ) : null}

          {navigation.headerLinks
            .filter((l) => l.href !== '/courses')
            .map((link) => (
              <Link
                key={`${link.label}-${link.href}`}
                href={link.external ? link.href : withBasePath(basePath, link.href)}
                target={link.external ? '_blank' : undefined}
                rel={link.external ? 'noreferrer' : undefined}
                className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeModeToggle />
          <UserProfileMenu />

          {actor ? (
            isStudioAdmin ? (
              <div className="hidden items-center gap-2 md:flex">
                <Button
                  asChild
                  size="sm"
                  variant="secondary"
                  shape={components.buttonVariant}
                >
                  <Link href={withBasePath(basePath, '/studio')}>
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    Admin Studio
                  </Link>
                </Button>
              </div>
            ) : null
          ) : (
            <div className="hidden md:flex md:items-center md:gap-2">
              <Button
                asChild
                variant="ghost"
                size="sm"
                shape={components.buttonVariant}
              >
                <Link href={withBasePath(basePath, '/login')}>
                  {navigation.ctaLabel || 'Sign In'}
                </Link>
              </Button>
              <Button asChild size="sm" shape={components.buttonVariant}>
                <Link href={withBasePath(basePath, '/register')}>
                  Get Started
                </Link>
              </Button>
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-border bg-background px-6 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            <Link
              href={withBasePath(basePath, '/courses')}
              onClick={() => setMobileOpen(false)}
              className="text-sm font-medium text-foreground"
            >
              {t('course.plural', 'Courses')}
            </Link>
            {actor ? (
              <>
                <Link
                  href={withBasePath(basePath, '/profile')}
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium text-foreground"
                >
                  Profile
                </Link>
                <Link
                  href={withBasePath(basePath, '/my-learning')}
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium text-foreground"
                >
                  My Learning
                </Link>
                {isStudioAdmin ? (
                  <Link
                    href={withBasePath(basePath, '/studio')}
                    onClick={() => setMobileOpen(false)}
                    className="text-sm font-medium text-primary"
                  >
                    Open Admin Studio →
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-left text-sm font-medium text-destructive"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link
                  href={withBasePath(basePath, '/login')}
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium text-foreground"
                >
                  Sign In
                </Link>
                <Link
                  href={withBasePath(basePath, '/register')}
                  onClick={() => setMobileOpen(false)}
                  className="text-sm font-medium text-primary"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter() {
  const { tenant, theme, basePath } = useTenantContext();
  const { navigation, branding } = theme;
  const showPoweredBy =
    !getPlanEntitlements(tenant.plan).featureFlags.brandingRemoval;

  return (
    <footer className="border-t border-border bg-muted/20">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-4 px-6 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center">
        <div>
          <p className="font-medium text-foreground">
            {branding.brandName || tenant.name}
          </p>
          <p className="mt-1 text-xs">
            {navigation.footerText ||
              `© ${new Date().getFullYear()} ${tenant.name}`}
            {showPoweredBy ? ' · Powered by ClassRoot' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <Link
            href={withBasePath(basePath, '/courses')}
            className="hover:text-foreground"
          >
            Browse Catalog
          </Link>
          {navigation.footerLinks.map((link) => (
            <Link
              key={`${link.label}-${link.href}`}
              href={link.external ? link.href : withBasePath(basePath, link.href)}
              target={link.external ? '_blank' : undefined}
              rel={link.external ? 'noreferrer' : undefined}
              className="hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </div>
      </div>
    </footer>
  );
}
