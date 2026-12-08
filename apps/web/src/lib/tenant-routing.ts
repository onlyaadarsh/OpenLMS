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
