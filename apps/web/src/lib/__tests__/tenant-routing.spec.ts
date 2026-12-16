import { describe, expect, it } from 'vitest';
import {
  buildStudioLoginRedirectPath,
  extractTenantSubPath,
  hasUnexpiredJwtCookie,
  isPlatformRootHost,
  isProtectedStudioPath,
  normalizeHostname,
  resolveTenantRouting,
} from '../tenant-routing';
import { sanitizeInternalRedirectPath } from '../client/auth-session';
import { extractApiErrorMessage, withBasePath } from '../client/tenant-client';

describe('Multi-tenant Edge routing helpers', () => {
  it('normalizes hosts and detects platform root domains', () => {
    expect(normalizeHostname('ACME.localhost:3000')).toBe('acme.localhost');
    expect(isPlatformRootHost('localhost', 'openlms.io')).toBe(true);
    expect(isPlatformRootHost('openlms.io', 'openlms.io')).toBe(true);
    expect(isPlatformRootHost('acme.openlms.io', 'openlms.io')).toBe(false);
    expect(isPlatformRootHost('learn.acme.com', 'openlms.io')).toBe(false);
  });

  it('rewrites subdomain and custom domain requests into /sites/[tenant]', () => {
    expect(
      resolveTenantRouting({
        pathname: '/courses',
        hostname: 'acme.openlms.io',
        rootDomain: 'openlms.io',
      }),
    ).toEqual({
      kind: 'rewrite',
      pathname: '/sites/acme.openlms.io/courses',
      tenantHost: 'acme.openlms.io',
      basePath: '',
    });

    expect(
      resolveTenantRouting({
        pathname: '/',
        hostname: 'learn.acme.com',
        rootDomain: 'openlms.io',
      }),
    ).toEqual({
      kind: 'rewrite',
      pathname: '/sites/learn.acme.com',
      tenantHost: 'learn.acme.com',
      basePath: '',
    });
  });

  it('supports /site/<slug> local preview routing and basePath link prefixes', () => {
    expect(
      resolveTenantRouting({
        pathname: '/site/leadership-lab/courses',
        hostname: 'localhost',
        rootDomain: 'openlms.io',
      }),
    ).toEqual({
      kind: 'rewrite',
      pathname: '/sites/leadership-lab/courses',
      tenantSlug: 'leadership-lab',
      basePath: '/site/leadership-lab',
    });

    expect(withBasePath('/site/leadership-lab', '/courses')).toBe(
      '/site/leadership-lab/courses',
    );
    expect(withBasePath('', '/courses')).toBe('/courses');
  });

  it('safely extracts readable strings from nested API error payloads', () => {
    expect(
      extractApiErrorMessage({
        statusCode: 403,
        message: {
          message: 'Purchase this course to unlock this lesson',
          error: 'Forbidden',
          statusCode: 403,
        },
      }),
    ).toBe('Purchase this course to unlock this lesson');

    expect(
      extractApiErrorMessage({ message: ['Field A invalid', 'Field B required'] }),
    ).toBe('Field A invalid, Field B required');
  });

  it('detects protected /studio paths, validates JWT expiry, and builds safe login redirects', () => {
    const pathDecision = resolveTenantRouting({
      pathname: '/site/thecoder/studio/courses/123',
      hostname: 'localhost',
      rootDomain: 'openlms.io',
    });
    expect(isProtectedStudioPath(pathDecision, '/site/thecoder/studio/courses/123')).toBe(true);
    expect(extractTenantSubPath(pathDecision, '/site/thecoder/studio/courses/123')).toBe('/studio/courses/123');
    expect(
      buildStudioLoginRedirectPath({
        basePath: pathDecision.basePath,
        subPath: '/studio/courses/123',
        search: '?tab=cover',
        reason: 'unauthorized',
      }),
    ).toBe('/site/thecoder/login?next=%2Fstudio%2Fcourses%2F123%3Ftab%3Dcover&reason=unauthorized');

    const hostDecision = resolveTenantRouting({
      pathname: '/studio',
      hostname: 'learn.thecoder.in',
      rootDomain: 'openlms.io',
    });
    expect(isProtectedStudioPath(hostDecision, '/studio')).toBe(true);
    const coursesHostDecision = resolveTenantRouting({
      pathname: '/courses',
      hostname: 'learn.thecoder.in',
      rootDomain: 'openlms.io',
    });
    expect(isProtectedStudioPath(coursesHostDecision, '/courses')).toBe(false);

    const makeJwt = (expSec: number) => {
      const payload = Buffer.from(JSON.stringify({ exp: expSec })).toString('base64url');
      return `hdr.${payload}.sig`;
    };
    expect(hasUnexpiredJwtCookie(undefined)).toBe(false);
    expect(hasUnexpiredJwtCookie('bad-token')).toBe(false);
    expect(hasUnexpiredJwtCookie(makeJwt(1000), 2_000_000)).toBe(false);
    expect(hasUnexpiredJwtCookie(makeJwt(5000), 2_000_000)).toBe(true);

    expect(sanitizeInternalRedirectPath('https://evil.com')).toBeNull();
    expect(sanitizeInternalRedirectPath('//evil.com')).toBeNull();
    expect(sanitizeInternalRedirectPath('/login?next=/studio')).toBeNull();
    expect(sanitizeInternalRedirectPath('/studio/courses/123')).toBe('/studio/courses/123');
  });
});
