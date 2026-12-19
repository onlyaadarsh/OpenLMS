export function normalizeHostname(hostHeader: string | null | undefined): string {
  if (!hostHeader) return '';
  return hostHeader.trim().toLowerCase().split(':')[0];
}

export function getPlatformRootDomain(): string {
  return (
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    process.env.PLATFORM_BASE_DOMAIN ||
    'openlms.local'
  )
    .trim()
    .toLowerCase();
}

export function isAppControlHost(
  hostname: string,
  rootDomain = 'openlms.local',
): boolean {
  const normalizedRoot = rootDomain.trim().toLowerCase().split(':')[0];
  if (!hostname || !normalizedRoot) return false;
  return (
    hostname === `app.${normalizedRoot}` || hostname === 'app.localhost'
  );
}

export function isPlatformRootHost(
  hostname: string,
  rootDomain = 'openlms.local',
): boolean {
  const normalizedRoot = rootDomain.trim().toLowerCase().split(':')[0];
  if (!hostname) return true;
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === normalizedRoot ||
    hostname === `www.${normalizedRoot}`
  ) {
    return true;
  }
  return false;
}

const PLATFORM_ROOT_ROUTES = new Set([
  'login',
  'onboarding',
  'workspace',
  'dashboard',
  'verify',
  'api',
  'robots.txt',
  'sitemap.xml',
  'site',
  'sites',
]);

export interface TenantRoutingDecision {
  kind: 'next' | 'rewrite';
  pathname?: string;
  tenantHost?: string;
  tenantSlug?: string;
  basePath: string;
  isAppHost?: boolean;
}

export function resolveTenantRouting(params: {
  pathname: string;
  hostname: string;
  rootDomain?: string;
}): TenantRoutingDecision {
  const { pathname, hostname, rootDomain = 'openlms.local' } = params;
  const isAppHost = isAppControlHost(hostname, rootDomain);
  const isRootHost = isPlatformRootHost(hostname, rootDomain);

  // API proxy requests inherit tenant host/slug headers
  if (pathname.startsWith('/api/v1') || pathname.startsWith('/api/revalidate')) {
    return {
      kind: 'next',
      tenantHost: isRootHost || isAppHost ? undefined : hostname,
      basePath: '',
      ...(isAppHost ? { isAppHost: true } : {}),
    };
  }

  // Custom domains and tenant subdomains rewrite cleanly into app/(home)/[tenant]
  if (!isRootHost && !isAppHost) {
    const hostPrefix = `/${hostname}`;
    if (pathname !== hostPrefix && !pathname.startsWith(`${hostPrefix}/`)) {
      return {
        kind: 'rewrite',
        pathname: `${hostPrefix}${pathname === '/' ? '' : pathname}`,
        tenantHost: hostname,
        basePath: '',
      };
    }
    return {
      kind: 'next',
      tenantHost: hostname,
      basePath: '',
    };
  }

  // Direct path-based tenant routing on root/app hosts: /<slug>/... -> app/(home)/[tenant]/...
  const trimmed = pathname.replace(/^\/+/, '');
  const slashIndex = trimmed.indexOf('/');
  const firstSegment = (slashIndex === -1 ? trimmed : trimmed.slice(0, slashIndex))
    .trim()
    .toLowerCase();

  if (!firstSegment || PLATFORM_ROOT_ROUTES.has(firstSegment)) {
    return {
      kind: 'next',
      basePath: '',
      ...(isAppHost ? { isAppHost: true } : {}),
    };
  }

  return {
    kind: 'next',
    tenantSlug: firstSegment,
    basePath: `/${firstSegment}`,
    ...(isAppHost ? { isAppHost: true } : {}),
  };
}

export function extractTenantSubPath(
  decision: TenantRoutingDecision,
  originalPathname: string,
): string {
  if (decision.basePath) {
    const trimmed = originalPathname.startsWith(decision.basePath)
      ? originalPathname.slice(decision.basePath.length)
      : originalPathname;
    return trimmed || '/';
  }

  const effectivePath =
    decision.kind === 'rewrite' && decision.pathname
      ? decision.pathname
      : originalPathname;

  if (decision.tenantHost) {
    const hostPrefix = `/${decision.tenantHost}`;
    if (effectivePath.startsWith(hostPrefix)) {
      return effectivePath.slice(hostPrefix.length) || '/';
    }
  }

  return originalPathname || '/';
}

export function isProtectedStudioPath(
  decision: TenantRoutingDecision,
  originalPathname: string,
): boolean {
  const subPath = extractTenantSubPath(decision, originalPathname);
  return subPath === '/studio' || subPath.startsWith('/studio/');
}

export function hasUnexpiredJwtCookie(
  token: string | undefined,
  nowMs = Date.now(),
): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const json = atob(padded);
    const payload = JSON.parse(json) as { exp?: unknown };
    if (typeof payload.exp === 'number' && payload.exp * 1000 <= nowMs) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function buildStudioLoginRedirectPath(params: {
  basePath: string;
  subPath: string;
  search?: string;
  reason?: 'unauthorized' | 'session_expired';
}): string {
  const nextTarget = `${params.subPath || '/studio'}${params.search || ''}`;
  const prefix = params.basePath || '';
  const query = new URLSearchParams({ next: nextTarget });
  if (params.reason) {
    query.set('reason', params.reason);
  }
  return `${prefix}/login?${query.toString()}`;
}
