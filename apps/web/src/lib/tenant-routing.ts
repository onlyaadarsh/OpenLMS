export function normalizeHostname(hostHeader: string | null | undefined): string {
  if (!hostHeader) return '';
  return hostHeader.trim().toLowerCase().split(':')[0];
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

export interface TenantRoutingDecision {
  kind: 'next' | 'rewrite';
  pathname?: string;
  tenantHost?: string;
  tenantSlug?: string;
  basePath: string;
}

export function resolveTenantRouting(params: {
  pathname: string;
  hostname: string;
  rootDomain?: string;
}): TenantRoutingDecision {
  const { pathname, hostname, rootDomain = 'openlms.local' } = params;
  const isRootHost = isPlatformRootHost(hostname, rootDomain);

  // Path-based local/preview tenant routing: /site/<slug>/...
  if (pathname.startsWith('/site/')) {
    const rest = pathname.slice('/site/'.length);
    const slashIndex = rest.indexOf('/');
    const slug = (slashIndex === -1 ? rest : rest.slice(0, slashIndex))
      .trim()
      .toLowerCase();
    const subPath = slashIndex === -1 ? '/' : rest.slice(slashIndex) || '/';

    if (slug) {
      return {
        kind: 'rewrite',
        pathname: `/sites/${slug}${subPath === '/' ? '' : subPath}`,
        tenantSlug: slug,
        basePath: `/site/${slug}`,
      };
    }
  }

  // API proxy requests inherit tenant host/slug headers
  if (pathname.startsWith('/api/v1')) {
    return {
      kind: 'next',
      tenantHost: isRootHost ? undefined : hostname,
      basePath: '',
    };
  }

  if (!isRootHost && !pathname.startsWith('/sites')) {
    return {
      kind: 'rewrite',
      pathname: `/sites/${hostname}${pathname === '/' ? '' : pathname}`,
      tenantHost: hostname,
      basePath: '',
    };
  }

  return {
    kind: 'next',
    basePath: '',
  };
}

export function extractTenantSubPath(
  decision: TenantRoutingDecision,
  originalPathname: string,
): string {
  const effectivePath =
    decision.kind === 'rewrite' && decision.pathname
      ? decision.pathname
      : originalPathname;
  if (effectivePath.startsWith('/sites/')) {
    const rest = effectivePath.slice('/sites/'.length);
    const slashIdx = rest.indexOf('/');
    return slashIdx === -1 ? '/' : rest.slice(slashIdx) || '/';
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
