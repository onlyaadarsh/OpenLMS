import { NextRequest, NextResponse } from 'next/server';
import { canAccessStudio } from '@/lib/client/auth-session';
import {
  buildStudioLoginRedirectPath,
  extractTenantSubPath,
  hasUnexpiredJwtCookie,
  isProtectedStudioPath,
  normalizeHostname,
  resolveTenantRouting,
} from '@/lib/tenant-routing';

export async function middleware(request: NextRequest) {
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

  if (isProtectedStudioPath(decision, pathname)) {
    const accessToken = request.cookies.get('access_token')?.value;
    const subPath = extractTenantSubPath(decision, pathname);

    const redirectToLogin = (
      reason?: 'unauthorized' | 'session_expired',
      clearCookie = false,
    ) => {
      const loginPath = buildStudioLoginRedirectPath({
        basePath: decision.basePath,
        subPath,
        search,
        reason,
      });
      const res = NextResponse.redirect(new URL(loginPath, request.url));
      if (clearCookie) {
        res.cookies.delete('access_token');
      }
      return res;
    };

    if (!hasUnexpiredJwtCookie(accessToken)) {
      return redirectToLogin(accessToken ? 'session_expired' : undefined, Boolean(accessToken));
    }

    const apiUrl =
      process.env.API_INTERNAL_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      'http://localhost:4000';
    const verifyHeaders: Record<string, string> = {
      cookie: `access_token=${accessToken}`,
    };
    if (decision.tenantHost) {
      verifyHeaders['x-tenant-host'] = decision.tenantHost;
    }
    if (decision.tenantSlug) {
      verifyHeaders['x-tenant-slug'] = decision.tenantSlug;
    }

    try {
      const authRes = await fetch(`${apiUrl}/api/v1/auth/me`, {
        headers: verifyHeaders,
        cache: 'no-store',
      });

      if (authRes.status === 401 || authRes.status === 403 || !authRes.ok) {
        return redirectToLogin(
          'unauthorized',
          authRes.status === 401,
        );
      }

      const payload = (await authRes.json().catch(() => null)) as {
        actor?: Parameters<typeof canAccessStudio>[0];
      } | null;
      if (!canAccessStudio(payload?.actor)) {
        return redirectToLogin('unauthorized');
      }
    } catch {
      // Transient backend reachability issue falls back to client StudioShell verification
    }
  }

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
