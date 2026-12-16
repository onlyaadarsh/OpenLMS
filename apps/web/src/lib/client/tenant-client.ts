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

export function extractApiErrorMessage(
  payload: unknown,
  fallback = 'Something went wrong.',
): string {
  if (!payload) return fallback;
  if (typeof payload === 'string') return payload.trim() || fallback;
  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message;
    }
    if (Array.isArray(obj.message) && obj.message.length > 0) {
      return obj.message.map((item) => String(item)).join(', ');
    }
    if (obj.message && typeof obj.message === 'object') {
      return extractApiErrorMessage(obj.message, fallback);
    }
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error;
    }
  }
  return fallback;
}

export async function revalidateTenantStorefront(
  slug: string,
  host?: string,
): Promise<void> {
  await fetch('/api/revalidate', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug, host }),
  }).catch(() => undefined);
}
