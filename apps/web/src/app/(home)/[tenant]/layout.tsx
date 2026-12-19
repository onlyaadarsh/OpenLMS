import React from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PauseCircle } from 'lucide-react';
import { TenantStatus, ThemeModePolicy } from '@openlms/types';
import {
  fetchPublicThemeBundle,
  fetchResolvedTenant,
} from '@/lib/server/tenant-api';
import { resolveTenantBaseUrl } from '@/lib/server/seo';
import { TenantProvider } from '@/components/tenant/TenantContext';
import { StorefrontFrame } from '@/components/tenant/SiteChrome';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string }>;
}): Promise<Metadata> {
  const { tenant: tenantParam } = await params;
  const reqHeaders = await headers();
  const basePath = reqHeaders.get('x-openlms-base-path') || '';

  const [tenant, themeBundle] = await Promise.all([
    fetchResolvedTenant(tenantParam),
    fetchPublicThemeBundle(tenantParam),
  ]);

  if (!tenant) {
    return { title: 'Workspace Not Found — OpenLMS' };
  }

  if (tenant.status === TenantStatus.SUSPENDED) {
    return {
      title: `${tenant.name} — Temporarily Paused`,
      description: 'This academy is currently paused.',
    };
  }

  if (!themeBundle) {
    return { title: `${tenant.name} — OpenLMS` };
  }

  const brandName = themeBundle?.theme.branding.brandName || tenant.name;
  const description =
    themeBundle?.theme.branding.tagline ||
    `Explore courses and programs from ${brandName}.`;
  const canonicalBase = resolveTenantBaseUrl({
    requestHeaders: reqHeaders,
    tenantHost: tenant.host,
    basePath,
  });

  return {
    metadataBase: new URL(canonicalBase),
    title: {
      default: `${brandName} — Learning Academy`,
      template: `%s | ${brandName}`,
    },
    description,
    icons: themeBundle?.theme.branding.faviconUrl
      ? { icon: themeBundle.theme.branding.faviconUrl }
      : undefined,
    alternates: {
      canonical: canonicalBase,
    },
    openGraph: {
      type: 'website',
      siteName: brandName,
      title: `${brandName} — Learning Academy`,
      description,
      url: canonicalBase,
      images: themeBundle?.theme.branding.logoLightUrl
        ? [{ url: themeBundle.theme.branding.logoLightUrl, alt: brandName }]
        : undefined,
    },
  };
}

export default async function TenantSiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tenant: string }>;
}) {
  const { tenant: tenantParam } = await params;
  const reqHeaders = await headers();
  const basePath = reqHeaders.get('x-openlms-base-path') || '';

  const [tenant, themeBundle] = await Promise.all([
    fetchResolvedTenant(tenantParam),
    fetchPublicThemeBundle(tenantParam),
  ]);

  if (!tenant) {
    notFound();
  }

  if (tenant.status === TenantStatus.SUSPENDED) {
    const isAdminBan = tenant.suspendedReason === 'admin';
    return (
      <main className="flex min-h-screen items-center justify-center bg-muted/30 px-6 py-16 text-foreground">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <PauseCircle className="h-6 w-6" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {tenant.slug}
          </p>
          <h1 className="mt-1 font-heading text-2xl font-bold text-foreground">
            {isAdminBan
              ? `${tenant.name} Is Unavailable`
              : `${tenant.name} Is Temporarily Paused`}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {isAdminBan
              ? 'This academy is currently unavailable. Please contact support if you need assistance.'
              : 'This academy is temporarily paused right now. Please check back later or contact the academy administrator if you need help.'}
          </p>
        </div>
      </main>
    );
  }

  if (!themeBundle) {
    notFound();
  }

  const forceDark =
    themeBundle.theme.modePolicy === ThemeModePolicy.DARK_ONLY;
  const themeInitScript = `
(function() {
  try {
    var policy = ${JSON.stringify(themeBundle.theme.modePolicy)};
    var defMode = ${JSON.stringify(themeBundle.theme.defaultMode)};
    var root = document.documentElement;
    if (policy === 'dark_only') { root.classList.add('dark'); return; }
    if (policy === 'light_only') { root.classList.remove('dark'); return; }
    var saved = window.localStorage.getItem('openlms-color-mode');
    var useDark = saved ? saved === 'dark' : (defMode === 'dark' || (defMode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
    root.classList.toggle('dark', Boolean(useDark));
  } catch (e) {}
})();`;

  return (
    <div
      id="openlms-site-root"
      className={
        forceDark
          ? 'dark min-h-screen flex flex-col bg-background text-foreground'
          : 'min-h-screen flex flex-col bg-background text-foreground'
      }
    >
      <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      <style
        id="openlms-theme"
        dangerouslySetInnerHTML={{ __html: themeBundle.css }}
      />
      {themeBundle.googleFontsUrl ? (
        // eslint-disable-next-line @next/next/no-page-custom-font
        <link rel="stylesheet" href={themeBundle.googleFontsUrl} />
      ) : null}

      <TenantProvider
        tenant={tenant}
        theme={themeBundle.theme}
        copy={themeBundle.copy}
        basePath={basePath}
      >
        <StorefrontFrame>{children}</StorefrontFrame>
      </TenantProvider>
    </div>
  );
}
