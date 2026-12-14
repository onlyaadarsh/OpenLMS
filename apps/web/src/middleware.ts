import { NextRequest, NextResponse } from 'next/server';
import { normalizeHostname, resolveTenantRouting } from '@/lib/tenant-routing';

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const rawHost =
    request.headers.get('x-forwarded-host') || request.headers.get('host');
  const hostname = normalizeHostname(rawHost);
  const rootDomain =
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    process.env.PLATFORM_BASE_DOMAIN ||
    'openlms.local';

  const decision = resolveTenantRouting({
    pathname,
    hostname,
    rootDomain,
  });

  const requestHeaders = new Headers(request.headers);
  if (decision.tenantHost) {
    requestHeaders.set('x-tenant-host', decision.tenantHost);
  }
  if (decision.tenantSlug) {
    requestHeaders.set('x-tenant-slug', decision.tenantSlug);
  }
  requestHeaders.set('x-openlms-base-path', decision.basePath);

  if (decision.kind === 'rewrite' && decision.pathname) {
    const rewriteUrl = new URL(`${decision.pathname}${search}`, request.url);
    return NextResponse.rewrite(rewriteUrl, {
      request: { headers: requestHeaders },
    });
  }

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|vendor/|api/v1/storage/local/).*)',
  ],
};
