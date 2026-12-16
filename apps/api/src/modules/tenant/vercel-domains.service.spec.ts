import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { VercelDomainsService } from './vercel-domains.service';

describe('VercelDomainsService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('reports disabled when token or project id is missing', () => {
    const emptyService = new VercelDomainsService(new ConfigService({}));
    expect(emptyService.isEnabled()).toBe(false);

    const configured = new VercelDomainsService(
      new ConfigService({
        VERCEL_AUTH_TOKEN: 'tok_123',
        VERCEL_PROJECT_ID: 'prj_123',
        VERCEL_TEAM_ID: 'team_123',
      }),
    );
    expect(configured.isEnabled()).toBe(true);
  });

  it('adds a custom domain and fetches Vercel recommended CNAME & verification challenges', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          name: 'learn.thecoder.in',
          verified: false,
          verification: [
            {
              type: 'TXT',
              domain: '_vercel.thecoder.in',
              value: 'vc-domain-verify=learn.thecoder.in,abc123',
              reason: 'pending_domain_verification',
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          misconfigured: true,
          recommendedCNAME: [
            { rank: 2, value: 'cname-fallback.vercel-dns.com.' },
            { rank: 1, value: 'cname.vercel-dns-017.com.' },
          ],
        }),
      });
    global.fetch = fetchMock as any;

    const service = new VercelDomainsService(
      new ConfigService({
        VERCEL_AUTH_TOKEN: 'tok_123',
        VERCEL_PROJECT_ID: 'prj_abc',
        VERCEL_TEAM_ID: 'team_xyz',
      }),
    );

    const res = await service.addDomainToProject('learn.thecoder.in');
    expect(res).toEqual({
      verified: false,
      misconfigured: true,
      cnameTarget: 'cname.vercel-dns-017.com',
      externalChallenges: [
        {
          type: 'TXT',
          host: '_vercel.thecoder.in',
          value: 'vc-domain-verify=learn.thecoder.in,abc123',
          reason: 'pending_domain_verification',
        },
      ],
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.vercel.com/v10/projects/prj_abc/domains?teamId=team_xyz',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://api.vercel.com/v6/domains/learn.thecoder.in/config?teamId=team_xyz',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('throws ConflictException when domain belongs to another Vercel project', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        status: 409,
        json: async () => ({
          error: {
            code: 'domain_already_in_use',
            message: 'Domain is already in use by another project',
          },
        }),
      })
      .mockResolvedValueOnce({
        status: 404,
        json: async () => ({}),
      });
    global.fetch = fetchMock as any;

    const service = new VercelDomainsService(
      new ConfigService({
        VERCEL_AUTH_TOKEN: 'tok_123',
        VERCEL_PROJECT_ID: 'prj_abc',
      }),
    );

    await expect(service.addDomainToProject('learn.thecoder.in')).rejects.toThrow(
      ConflictException,
    );
  });

  it('ignores 404 when removing a domain from Vercel', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce({
      status: 404,
      json: async () => ({}),
    });
    global.fetch = fetchMock as any;

    const service = new VercelDomainsService(
      new ConfigService({
        VERCEL_AUTH_TOKEN: 'tok_123',
        VERCEL_PROJECT_ID: 'prj_abc',
      }),
    );

    await expect(
      service.removeDomainFromProject('learn.thecoder.in'),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.vercel.com/v9/projects/prj_abc/domains/learn.thecoder.in',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

