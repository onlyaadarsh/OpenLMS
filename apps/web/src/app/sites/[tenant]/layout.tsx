import React from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ThemeModePolicy } from '@openlms/types';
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

  if (!tenant || !themeBundle) {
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
