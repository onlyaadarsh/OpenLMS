import { describe, expect, it } from 'vitest';
import {
  isPlatformRootHost,
  normalizeHostname,
  resolveTenantRouting,
} from '../tenant-routing';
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
});
