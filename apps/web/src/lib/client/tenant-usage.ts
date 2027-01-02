'use client';

import { useCallback, useEffect, useState } from 'react';
import { TenantPlan, type TenantUsageSummary } from '@openlms/types';
import { isAppControlHost, isPlatformRootHost } from '../tenant-routing';
import { buildTenantClientHeaders } from './tenant-client';

export function formatPlanBadgeLabel(
  plan?: string | null,
  explicitLabel?: string | null,
): string {
  const key = String(plan || '')
    .trim()
    .toLowerCase();
  if (!key || key === TenantPlan.DEMO || key === TenantPlan.FREE) {
    return 'Free';
  }
  if (explicitLabel?.trim()) {
    return explicitLabel.trim();
  }
  switch (key) {
    case TenantPlan.STARTER:
      return 'Starter';
    case TenantPlan.PRO:
      return 'Pro';
    case TenantPlan.PLATINUM:
    case TenantPlan.ENTERPRISE:
      return 'Platinum';
    default:
      return key
        .split('-')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
  }
}

export function getSaasPricingUrl(tenantId?: string): string {
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');
  const defaultPricingBase =
    process.env.NODE_ENV !== 'production' || isLocalHost
      ? 'http://localhost:3001/pricing'
      : `https://${process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'classroot.in'}/pricing`;
  const base = process.env.NEXT_PUBLIC_SAAS_PRICING_URL || defaultPricingBase;
  if (!tenantId) return base;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}tenantId=${encodeURIComponent(tenantId)}`;
}

export function resolveWorkspaceUrls(workspace: {
  slug: string;
  primaryHost?: string;
  studioUrl?: string;
  storefrontUrl?: string;
}): {
  studioUrl: string;
  storefrontUrl: string;
  displayHost: string;
} {
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  if (isLocalHost || !workspace.studioUrl || !workspace.storefrontUrl) {
    return {
      studioUrl: `/${workspace.slug}/studio`,
      storefrontUrl: `/${workspace.slug}`,
      displayHost: `/${workspace.slug}`,
    };
  }

  return {
    studioUrl: workspace.studioUrl,
    storefrontUrl: workspace.storefrontUrl,
    displayHost: workspace.primaryHost || `/${workspace.slug}`,
  };
}

/**
 * Resolves the Workspace Console URL from inside any tenant Studio (path-based or subdomain/custom domain).
 */
export function resolveWorkspaceConsoleUrl(options?: {
  basePath?: string;
  hostname?: string;
  protocol?: string;
  port?: string;
  rootDomain?: string;
  appUrl?: string;
}): string {
  if (options?.basePath) {
    return '/workspace';
  }
  const hasWindow = typeof window !== 'undefined';
  const hostname =
    options?.hostname ?? (hasWindow ? window.location.hostname : '');
  const protocol =
    options?.protocol ?? (hasWindow ? window.location.protocol : 'https:');
  const port = options?.port ?? (hasWindow ? window.location.port : '');
  const rootDomain =
    options?.rootDomain ||
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    'classroot.in';
  const normalizedRoot = rootDomain.trim().toLowerCase().split(':')[0];

  if (
    !hostname ||
    isPlatformRootHost(hostname, normalizedRoot) ||
    isAppControlHost(hostname, normalizedRoot)
  ) {
    return '/workspace';
  }

  if (hostname.endsWith('.localhost') || hostname.endsWith('.127.0.0.1')) {
    const baseHost = hostname.endsWith('.127.0.0.1') ? '127.0.0.1' : 'localhost';
    return `${protocol}//${baseHost}${port ? `:${port}` : ''}/workspace`;
  }

  const configuredAppUrl = (
    options?.appUrl ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ''
  )
    .trim()
    .replace(/\/$/, '');
  if (configuredAppUrl) {
    return `${configuredAppUrl}/workspace`;
  }

  return `https://app.${normalizedRoot}/workspace`;
}

export function resolvePostAuthDestination(
  workspaces: Array<{
    slug: string;
    status?: string;
    primaryHost?: string;
    studioUrl?: string;
    storefrontUrl?: string;
  }>,
  explicitNext?: string | null,
): string {
  const sanitizedNext =
    explicitNext && explicitNext.startsWith('/') && !explicitNext.startsWith('//')
      ? explicitNext
      : null;

  if (
    sanitizedNext &&
    sanitizedNext !== '/onboarding' &&
    sanitizedNext !== '/workspace' &&
    sanitizedNext !== '/dashboard'
  ) {
    return sanitizedNext;
  }

  if (workspaces.length === 0) {
    return '/onboarding';
  }
  if (workspaces.length === 1 && workspaces[0].status !== 'suspended') {
    return resolveWorkspaceUrls(workspaces[0]).studioUrl;
  }
  return '/workspace';
}

export function useTenantUsage(tenantSlug?: string) {
  const [usageSummary, setUsageSummary] = useState<TenantUsageSummary | null>(
    null,
  );
  const [loading, setLoading] = useState(Boolean(tenantSlug));

  const refreshUsage = useCallback(async () => {
    if (!tenantSlug) return;
    try {
      const res = await fetch('/api/v1/tenants/current/usage', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as TenantUsageSummary;
        if (data?.entitlements) {
          setUsageSummary(data);
        }
      }
    } catch {
      // ignore transient usage fetch failure
    } finally {
      setLoading(false);
    }
  }, [tenantSlug]);

  useEffect(() => {
    void refreshUsage();
  }, [refreshUsage]);

  const enforced = Boolean(usageSummary?.saasPlansEnabled);
  const entitlements = usageSummary?.entitlements;
  const usage = usageSummary?.usage;

  const courseLimitReached = Boolean(
    enforced &&
      entitlements &&
      usage &&
      entitlements.maxCourses !== null &&
      usage.coursesCount >= entitlements.maxCourses,
  );

  const videoStorageUsedBytes = usage?.videoStorageBytes ?? 0;
  const videoStorageMaxBytes = enforced
    ? (entitlements?.maxVideoStorageBytes ?? null)
    : null;
  const videoStorageRemainingBytes =
    enforced && videoStorageMaxBytes !== null
      ? Math.max(0, videoStorageMaxBytes - videoStorageUsedBytes)
      : null;
  const videoStorageLimitReached = Boolean(
    enforced &&
      videoStorageMaxBytes !== null &&
      videoStorageUsedBytes >= videoStorageMaxBytes,
  );

  const customDomainsEnabled = usageSummary
    ? Boolean(usageSummary.customDomainsEnabled)
    : true;

  const customDomainsAllowed =
    customDomainsEnabled &&
    (enforced ? Boolean(entitlements?.customDomains ?? true) : true);

  const customAuthProvidersAllowed = enforced
    ? entitlements?.customAuthProviders !== false
    : true;

  const paymentGatewaysAllowed = enforced
    ? entitlements?.paymentGateways !== false
    : true;

  const whiteLabelSmtpAllowed = enforced
    ? entitlements?.whiteLabelSmtp !== false
    : true;

  return {
    loading,
    usageSummary,
    refreshUsage,
    enforced,
    customDomainsEnabled,
    courseLimitReached,
    videoStorageUsedBytes,
    videoStorageMaxBytes,
    videoStorageRemainingBytes,
    videoStorageLimitReached,
    customDomainsAllowed,
    customAuthProvidersAllowed,
    paymentGatewaysAllowed,
    whiteLabelSmtpAllowed,
    planLabel: usageSummary
      ? formatPlanBadgeLabel(usageSummary.plan, usageSummary.entitlements?.label)
      : null,
  };
}
