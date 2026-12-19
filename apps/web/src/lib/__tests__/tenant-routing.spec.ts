import { describe, expect, it } from 'vitest';
import {
  buildStudioLoginRedirectPath,
  extractTenantSubPath,
  hasUnexpiredJwtCookie,
  isAppControlHost,
  isPlatformRootHost,
  isProtectedStudioPath,
  normalizeHostname,
  resolveTenantRouting,
} from '../tenant-routing';
import { sanitizeInternalRedirectPath } from '../client/auth-session';
import { extractApiErrorMessage, withBasePath } from '../client/tenant-client';
import {
  formatPlanBadgeLabel,
  getSaasPricingUrl,
  resolvePostAuthDestination,
  resolveWorkspaceConsoleUrl,
  resolveWorkspaceUrls,
} from '../client/tenant-usage';

describe('Multi-tenant Edge routing helpers', () => {
  it('normalizes hosts and detects platform root domains', () => {
    expect(normalizeHostname('ACME.localhost:3000')).toBe('acme.localhost');
    expect(isPlatformRootHost('localhost', 'openlms.io')).toBe(true);
    expect(isPlatformRootHost('openlms.io', 'openlms.io')).toBe(true);
    expect(isPlatformRootHost('acme.openlms.io', 'openlms.io')).toBe(false);
    expect(isPlatformRootHost('learn.acme.com', 'openlms.io')).toBe(false);
    expect(isAppControlHost('app.classroot.in', 'classroot.in')).toBe(true);
    expect(isAppControlHost('thecoder.classroot.in', 'classroot.in')).toBe(false);
    expect(
      resolveTenantRouting({
        pathname: '/workspace',
        hostname: 'app.classroot.in',
        rootDomain: 'classroot.in',
      }),
    ).toEqual({
      kind: 'next',
      basePath: '',
      isAppHost: true,
    });
  });

  it('rewrites subdomain and custom domain requests into /<hostname>', () => {
    expect(
      resolveTenantRouting({
        pathname: '/courses',
        hostname: 'acme.openlms.io',
        rootDomain: 'openlms.io',
      }),
    ).toEqual({
      kind: 'rewrite',
      pathname: '/acme.openlms.io/courses',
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
      pathname: '/learn.acme.com',
      tenantHost: 'learn.acme.com',
      basePath: '',
    });
  });

  it('supports direct /<slug> local preview routing and basePath link prefixes', () => {
    expect(
      resolveTenantRouting({
        pathname: '/leadership-lab/courses',
        hostname: 'localhost',
        rootDomain: 'openlms.io',
      }),
    ).toEqual({
      kind: 'next',
      tenantSlug: 'leadership-lab',
      basePath: '/leadership-lab',
    });

    expect(withBasePath('/leadership-lab', '/courses')).toBe(
      '/leadership-lab/courses',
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
      pathname: '/thecoder/studio/courses/123',
      hostname: 'localhost',
      rootDomain: 'openlms.io',
    });
    expect(isProtectedStudioPath(pathDecision, '/thecoder/studio/courses/123')).toBe(true);
    expect(extractTenantSubPath(pathDecision, '/thecoder/studio/courses/123')).toBe('/studio/courses/123');
    expect(
      buildStudioLoginRedirectPath({
        basePath: pathDecision.basePath,
        subPath: '/studio/courses/123',
        search: '?tab=cover',
        reason: 'unauthorized',
      }),
    ).toBe('/thecoder/login?next=%2Fstudio%2Fcourses%2F123%3Ftab%3Dcover&reason=unauthorized');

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

  it('formats plan badge labels and builds external SaaS pricing URLs', () => {
    expect(formatPlanBadgeLabel('demo')).toBe('Free');
    expect(formatPlanBadgeLabel('free')).toBe('Free');
    expect(formatPlanBadgeLabel(undefined)).toBe('Free');
    expect(formatPlanBadgeLabel('starter')).toBe('Starter');
    expect(formatPlanBadgeLabel('pro')).toBe('Pro');
    expect(formatPlanBadgeLabel('platinum')).toBe('Platinum');
    expect(formatPlanBadgeLabel('enterprise')).toBe('Platinum');

    expect(getSaasPricingUrl()).toContain('/pricing');
    expect(getSaasPricingUrl('tenant-123')).toContain('tenantId=tenant-123');

    expect(resolvePostAuthDestination([])).toBe('/onboarding');
    expect(
      resolvePostAuthDestination([
        {
          slug: 'alpha',
          studioUrl: 'https://alpha.classroot.in/studio',
          storefrontUrl: 'https://alpha.classroot.in',
        },
      ]),
    ).toBe('https://alpha.classroot.in/studio');
    expect(
      resolvePostAuthDestination([{ slug: 'alpha' }]),
    ).toBe('/alpha/studio');
    expect(
      resolvePostAuthDestination([{ slug: 'alpha', status: 'suspended' }]),
    ).toBe('/workspace');
    expect(
      resolvePostAuthDestination([
        { slug: 'alpha' },
        { slug: 'beta' },
      ]),
    ).toBe('/workspace');
    expect(
      resolvePostAuthDestination([{ slug: 'alpha' }], '/alpha/studio/courses'),
    ).toBe('/alpha/studio/courses');

    expect(resolveWorkspaceUrls({ slug: 'alpha' })).toEqual({
      studioUrl: '/alpha/studio',
      storefrontUrl: '/alpha',
      displayHost: '/alpha',
    });

    expect(resolveWorkspaceConsoleUrl({ basePath: '/alpha' })).toBe(
      '/workspace',
    );
    expect(
      resolveWorkspaceConsoleUrl({ hostname: 'localhost', port: '3000' }),
    ).toBe('/workspace');
    expect(
      resolveWorkspaceConsoleUrl({
        hostname: 'alpha.localhost',
        protocol: 'http:',
        port: '3000',
      }),
    ).toBe('http://localhost:3000/workspace');
    expect(
      resolveWorkspaceConsoleUrl({
        hostname: 'alpha.classroot.in',
        rootDomain: 'classroot.in',
      }),
    ).toBe('https://app.classroot.in/workspace');
  });
});
