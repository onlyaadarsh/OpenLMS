import type { Request } from 'express';

/**
 * Extracts the first trimmed non-empty token from a single or comma-separated header.
 */
export function firstHeaderValue(
  value: string | string[] | undefined,
): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  const first = raw.split(',')[0]?.trim();
  return first || undefined;
}

/**
 * Extracts a safe protocol scheme (`http` or `https`) from an incoming header or Express request.
 */
function resolveProtocol(req: Pick<Request, 'headers' | 'protocol'>): 'http' | 'https' {
  const raw = firstHeaderValue(req.headers['x-forwarded-proto']) || req.protocol;
  return raw?.toLowerCase() === 'https' ? 'https' : 'http';
}

/**
 * Strips whitespace and rejects invalid characters from host headers (`host[:port]`).
 */
function sanitizeHostHeader(rawHost?: string): string | undefined {
  if (!rawHost) return undefined;
  const cleaned = rawHost.trim().toLowerCase();
  if (!cleaned || /[/?#\\@\s]/.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

/**
 * Normalizes an HTTP(S) base URL to its scheme+host+port origin (strips `/api/v1` or trailing slashes).
 */
export function normalizeOriginUrl(rawUrl?: string): string | undefined {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

/**
 * Resolves public storefront and API webhook origins behind Caddy / Next.js rewrites.
 */
export function resolveCheckoutOrigins(params: {
  req: Pick<Request, 'headers' | 'protocol' | 'get'>;
  apiPublicUrl?: string;
  clientHomepage?: string;
}): { siteOrigin: string; apiOrigin: string } {
  const { req, apiPublicUrl, clientHomepage } = params;
  const proto = resolveProtocol(req);
  const forwardedHost = sanitizeHostHeader(
    firstHeaderValue(req.headers['x-forwarded-host']),
  );
  const tenantHost = sanitizeHostHeader(
    firstHeaderValue(req.headers['x-tenant-host']),
  );
  const reqHost = sanitizeHostHeader(firstHeaderValue(req.get('host')));

  let siteOrigin: string;
  if (tenantHost) {
    const siteHost =
      forwardedHost && forwardedHost.split(':')[0] === tenantHost.split(':')[0]
        ? forwardedHost
        : tenantHost;
    siteOrigin = `${proto}://${siteHost}`;
  } else {
    siteOrigin =
      normalizeOriginUrl(clientHomepage) ||
      (forwardedHost ? `${proto}://${forwardedHost}` : 'http://localhost:3000');
  }

  const configuredApiOrigin = normalizeOriginUrl(apiPublicUrl);
  if (configuredApiOrigin) {
    return { siteOrigin, apiOrigin: configuredApiOrigin };
  }

  const isInternalHost = Boolean(
    reqHost && /^(api|web|localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqHost),
  );
  const apiHost =
    forwardedHost ||
    (tenantHost && (!reqHost || isInternalHost) ? tenantHost : reqHost) ||
    'localhost:4000';

  return {
    siteOrigin,
    apiOrigin: `${proto}://${apiHost}`,
  };
}

/**
 * Resolves the browser-facing workspace base URL (`https://custom.domain` or `http://localhost:3000/<slug>`)
 * for transactional email CTAs and certificate verification links.
 */
export function resolveTenantSiteOrigin(params: {
  req: Pick<Request, 'headers' | 'protocol' | 'get'>;
  tenantSlug?: string;
  clientHomepage?: string;
}): string | undefined {
  const { req, tenantSlug, clientHomepage } = params;
  const proto = resolveProtocol(req);
  const forwardedHost = sanitizeHostHeader(
    firstHeaderValue(req.headers['x-forwarded-host']),
  );
  const tenantHost = sanitizeHostHeader(
    firstHeaderValue(req.headers['x-tenant-host']),
  );

  if (tenantHost) {
    const siteHost =
      forwardedHost && forwardedHost.split(':')[0] === tenantHost.split(':')[0]
        ? forwardedHost
        : tenantHost;
    return `${proto}://${siteHost}`;
  }

  const baseOrigin =
    normalizeOriginUrl(clientHomepage) ||
    (forwardedHost ? `${proto}://${forwardedHost}` : undefined);

  if (!baseOrigin) {
    return undefined;
  }

  return tenantSlug
    ? `${baseOrigin}/${encodeURIComponent(tenantSlug)}`
    : baseOrigin;
}

/**
 * Builds a CORS origin callback allowing root domains, workspace subdomains, and verified custom domains.
 */
export function createCorsOriginValidator(params: {
  clientHomepage?: string;
  corsOrigins?: string;
  baseDomain?: string;
  nodeEnv?: string;
  isVerifiedHost: (hostname: string) => Promise<boolean>;
}) {
  const staticOrigins = new Set<string>();
  const normalizedHomepage = normalizeOriginUrl(params.clientHomepage);
  if (normalizedHomepage) staticOrigins.add(normalizedHomepage);

  for (const item of (params.corsOrigins || '').split(',')) {
    const normalized = normalizeOriginUrl(item);
    if (normalized) staticOrigins.add(normalized);
  }

  if (params.nodeEnv !== 'production') {
    staticOrigins.add('http://localhost:3000');
    staticOrigins.add('http://127.0.0.1:3000');
    staticOrigins.add('http://localhost:3001');
    staticOrigins.add('http://127.0.0.1:3001');
  }

  const normalizedBaseDomain = (params.baseDomain || 'openlms.local')
    .trim()
    .toLowerCase()
    .split(':')[0];

  return async (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void,
  ) => {
    if (!origin) {
      callback(null, true);
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      callback(null, false);
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      callback(null, false);
      return;
    }

    if (staticOrigins.has(parsed.origin)) {
      callback(null, true);
      return;
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      normalizedBaseDomain &&
      (hostname === normalizedBaseDomain ||
        hostname.endsWith(`.${normalizedBaseDomain}`))
    ) {
      callback(null, true);
      return;
    }

    if (params.nodeEnv !== 'production' && hostname.endsWith('.localhost')) {
      callback(null, true);
      return;
    }

    try {
      const allowed = await params.isVerifiedHost(hostname);
      callback(null, allowed);
    } catch {
      callback(null, false);
    }
  };
}
