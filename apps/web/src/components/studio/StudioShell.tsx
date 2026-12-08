'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Award,
  BookOpen,
  CreditCard,
  ExternalLink,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Palette,
  Plug,
  PlusCircle,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import { logoutSession } from '@/lib/client/auth-session';
import { withBasePath } from '@/lib/client/tenant-client';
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems = [
    {
      label: 'Overview',
      href: '/studio',
      icon: LayoutDashboard,
      exact: true,
    },
    {
      label: t('course.plural', 'Courses'),
      href: '/studio/courses',
      icon: BookOpen,
      exact: false,
    },
    {
      label: `New ${t('course.singular', 'Course')}`,
      href: '/studio/courses/new',
      icon: PlusCircle,
      exact: true,
    },
    {
      label: 'Brand & Theme',
      href: '/studio/theme',
      icon: Palette,
      exact: false,
    },
    {
      label: 'Payments & Billing',
      href: '/studio/payments',
      icon: CreditCard,
      exact: false,
    },
    {
      label: 'Certificates & Emails',
      href: '/studio/certificates',
      icon: Award,
      exact: false,
    },
    {
      label: 'AI Copilot & Keys',
      href: '/studio/ai',
      icon: Sparkles,
      exact: false,
    },
    {
      label: 'Integrations & API',
      href: '/studio/integrations',
      icon: Plug,
      exact: false,
    },
    {
      label: 'Settings & Domains',
      href: '/studio/settings',
      icon: Settings,
      exact: false,
    },
  ];

  const isActive = (href: string, exact: boolean) => {
    const full = withBasePath(basePath, href);
    if (exact) return pathname === full;
    if (href === '/studio/courses' && pathname === withBasePath(basePath, '/studio/courses/new')) {
      return false;
    }
    return pathname?.startsWith(full);
  };

  const handleSignOut = async () => {
    await logoutSession(tenant.slug);
    await refreshActor();
    router.push(withBasePath(basePath, '/login'));
  };

  if (actorLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/20 text-sm text-muted-foreground">
        Loading Admin Studio...
      </div>
    );
  }

  if (!actor || !isStudioAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/20 px-6">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-xl font-bold text-foreground">
            Admin Studio Access Required
          </h1>
          <p className="text-sm text-muted-foreground">
            {actor
              ? 'Your current account is a learner account. Sign in with a Tenant Owner or Instructor account to manage courses and branding.'
              : 'Sign in with your workspace administrator or instructor account to enter Studio.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button asChild>
              <Link href={withBasePath(basePath, '/login')}>Sign In</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={withBasePath(basePath, '/courses')}>
                Go to Academy Storefront
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-4">
          <Link
            href={withBasePath(basePath, '/studio')}
            className="flex items-center gap-2.5"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">
                {theme.branding.brandName || tenant.name}
              </p>
              <p className="text-[11px] text-muted-foreground">Admin Studio</p>
            </div>
          </Link>
        </div>

        <nav aria-label="Studio navigation" className="space-y-1 px-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={withBasePath(basePath, item.href)}
                onClick={() => setMobileNavOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="px-3">
          <Link
            href={withBasePath(basePath, '/')}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <span>View Live Academy</span>
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
          </Link>
        </div>
      </div>

      <div className="space-y-3 border-t border-border p-4">
        <div className="rounded-lg bg-muted/40 p-3">
          <p className="truncate text-xs font-semibold text-foreground">
            {actor.firstName
              ? `${actor.firstName} ${actor.lastName || ''}`
              : actor.email}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {actor.email}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {(actor.roles || []).map((role) => (
              <Badge key={role} variant="secondary" className="text-[10px]">
                {role}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Link
            href={withBasePath(basePath, '/my-learning')}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Learner Portal
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            className="text-xs text-destructive hover:text-destructive"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-muted/20 text-foreground">
      {/* Desktop persistent left sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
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
          <Link
            href={withBasePath(basePath, '/')}
            className="text-xs font-medium text-primary"
          >
            Live Site ↗
          </Link>
        </header>

        <main className="flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
