import type { Request } from 'express';
import {
  createCorsOriginValidator,
  normalizeOriginUrl,
  resolveCheckoutOrigins,
  resolveTenantSiteOrigin,
} from './request-origin';

function mockReq(params: {
  headers?: Record<string, string | string[] | undefined>;
  protocol?: string;
  host?: string;
}): Pick<Request, 'headers' | 'protocol' | 'get'> {
  return {
    headers: params.headers ?? {},
    protocol: params.protocol ?? 'http',
    get: ((name: string) =>
      name.toLowerCase() === 'host' ? params.host : undefined) as any,
  };
}

describe('request-origin helpers', () => {
  it('normalizes CLIENT_HOMEPAGE origins by stripping paths like /api/v1', () => {
    expect(normalizeOriginUrl('https://openlms.billionlogic.com/api/v1')).toBe(
      'https://openlms.billionlogic.com',
    );
    expect(normalizeOriginUrl('http://localhost:3000/')).toBe(
      'http://localhost:3000',
    );
  });

  it('resolves custom domain siteOrigin and apiOrigin behind Caddy/Next proxy', () => {
    const req = mockReq({
      protocol: 'http',
      host: 'api:4000',
      headers: {
        'x-forwarded-proto': 'https, http',
        'x-forwarded-host': 'learn.thecoder.in',
        'x-tenant-host': 'learn.thecoder.in',
      },
    });

    expect(
      resolveCheckoutOrigins({
        req,
        clientHomepage: 'https://openlms.billionlogic.com',
      }),
    ).toEqual({
      siteOrigin: 'https://learn.thecoder.in',
      apiOrigin: 'https://learn.thecoder.in',
    });
  });

  it('honors explicit API_PUBLIC_URL override for payment webhook callbacks', () => {
    const req = mockReq({
      host: 'api:4000',
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'learn.thecoder.in',
        'x-tenant-host': 'learn.thecoder.in',
      },
    });

    expect(
      resolveCheckoutOrigins({
        req,
        apiPublicUrl: 'https://api.openlms.billionlogic.com',
        clientHomepage: 'https://openlms.billionlogic.com',
      }),
    ).toEqual({
      siteOrigin: 'https://learn.thecoder.in',
      apiOrigin: 'https://api.openlms.billionlogic.com',
    });
  });

  it('validates CORS for platform domain, subdomains, and verified custom domains only', async () => {
    const validator = createCorsOriginValidator({
      clientHomepage: 'https://openlms.billionlogic.com',
      baseDomain: 'openlms.billionlogic.com',
      nodeEnv: 'production',
      isVerifiedHost: async (host) => host === 'learn.thecoder.in',
    });

    const check = (origin?: string) =>
      new Promise<boolean | undefined>((resolve, reject) =>
        validator(origin, (err, allow) =>
          err ? reject(err) : resolve(allow),
        ),
      );

    expect(await check(undefined)).toBe(true);
    expect(await check('https://openlms.billionlogic.com')).toBe(true);
    expect(await check('https://acme.openlms.billionlogic.com')).toBe(true);
    expect(await check('https://learn.thecoder.in')).toBe(true);
    expect(await check('https://evil.example.com')).toBe(false);
  });

  it('resolves tenant siteOrigin to /site/<slug> on localhost dev and custom host in prod', () => {
    const devReq = mockReq({
      protocol: 'http',
      host: 'localhost:4000',
      headers: {
        'x-tenant-slug': 'thecoder',
        'x-forwarded-host': 'localhost:3000',
      },
    });
    expect(
      resolveTenantSiteOrigin({
        req: devReq,
        tenantSlug: 'thecoder',
        clientHomepage: 'http://localhost:3000',
      }),
    ).toBe('http://localhost:3000/site/thecoder');

    const customDomainReq = mockReq({
      protocol: 'http',
      host: 'api:4000',
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'learn.thecoder.in',
        'x-tenant-host': 'learn.thecoder.in',
      },
    });
    expect(
      resolveTenantSiteOrigin({
        req: customDomainReq,
        tenantSlug: 'thecoder',
        clientHomepage: 'https://openlms.billionlogic.com',
      }),
    ).toBe('https://learn.thecoder.in');
  });
});
