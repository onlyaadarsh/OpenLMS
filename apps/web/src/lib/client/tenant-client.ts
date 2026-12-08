export function buildTenantClientHeaders(
  tenantSlug?: string,
): Record<string, string> {
  if (!tenantSlug) return {};
  return tenantSlug.includes('.')
    ? { 'x-tenant-host': tenantSlug }
    : { 'x-tenant-slug': tenantSlug };
}

export function withBasePath(basePath: string, href: string): string {
  if (!href) return basePath || '/';
  if (
    href.startsWith('http://') ||
    href.startsWith('https://') ||
    href.startsWith('mailto:')
  ) {
    return href;
  }
  if (!basePath) return href;
  const cleanHref = href.startsWith('/') ? href : `/${href}`;
  if (cleanHref === '/') return basePath;
  return `${basePath}${cleanHref}`;
}
