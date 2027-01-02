import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';

const mockResolveTxt = jest.fn();
jest.mock('node:dns/promises', () => ({
  __esModule: true,
  resolveTxt: (...args: unknown[]) => mockResolveTxt(...args),
}));
import {
  DomainType,
  PLANS,
  SslStatus,
  TenantAccountType,
  TenantPlan,
  TenantRole,
  TenantStatus,
} from '@openlms/types';
import { CacheService } from '../cache/cache.service';
import { TenantService } from './tenant.service';

describe('TenantService', () => {
  let cacheService: CacheService;

  beforeEach(async () => {
    mockResolveTxt.mockReset();
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('rejects reserved slugs and duplicate slugs', async () => {
    const tenantRepoMock: any = {
      findBySlugLean: jest
        .fn()
        .mockResolvedValue({ _id: new Types.ObjectId() }),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const ownerId = new Types.ObjectId().toHexString();

    await expect(
      service.createTenant(ownerId, {
        name: 'Admin Site',
        slug: 'admin',
        accountType: TenantAccountType.ORGANIZATION,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createTenant(ownerId, {
        name: 'Acme',
        slug: 'acme',
        accountType: TenantAccountType.ORGANIZATION,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('creates tenant, subdomain, TENANT_OWNER membership, and default theme', async () => {
    const tenantId = new Types.ObjectId();
    const themeId = new Types.ObjectId();
    const ownerId = new Types.ObjectId().toHexString();

    const tenantDoc: any = {
      _id: tenantId,
      name: 'Leadership Lab',
      slug: 'leadership-lab',
      status: TenantStatus.ACTIVE,
    };

    const tenantRepoMock: any = {
      findBySlugLean: jest.fn().mockResolvedValue(null),
      createTenant: jest.fn().mockResolvedValue(tenantDoc),
      createDomain: jest.fn().mockResolvedValue({
        host: 'leadership-lab.openlms.io',
      }),
      saveTenant: jest.fn().mockResolvedValue(tenantDoc),
    };
    const membershipMock: any = {
      ensureMembership: jest.fn().mockResolvedValue({}),
    };
    const themeMock: any = {
      provisionDefaultTheme: jest.fn().mockResolvedValue({ _id: themeId }),
    };

    const service = new TenantService(
      tenantRepoMock,
      membershipMock,
      themeMock,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const result = await service.createTenant(ownerId, {
      name: 'Leadership Lab',
      slug: 'leadership-lab',
      accountType: TenantAccountType.ORGANIZATION,
    });

    expect(result.primaryDomain.host).toBe('leadership-lab.openlms.io');
    expect(membershipMock.ensureMembership).toHaveBeenCalledWith({
      tenantId: String(tenantId),
      userId: ownerId,
      roles: [TenantRole.TENANT_OWNER],
    });
    expect(themeMock.provisionDefaultTheme).toHaveBeenCalledWith(
      String(tenantId),
      'Leadership Lab',
    );
    expect(tenantDoc.active_theme_id).toEqual(themeId);
  });

  it('resolves subdomain hosts and caches result in CacheService', async () => {
    const tenantId = new Types.ObjectId();
    const tenantRepoMock: any = {
      findDomainByHostLean: jest.fn().mockResolvedValue(null),
      findBySlugLean: jest.fn().mockResolvedValue({
        _id: tenantId,
        slug: 'acme',
        name: 'Acme Academy',
        status: TenantStatus.ACTIVE,
        settings: { allowSelfSignup: true },
      }),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const first = await service.resolveByHost('acme.openlms.io:3000');
    const second = await service.resolveByHost('acme.openlms.io');

    expect(first?.tenantId).toBe(String(tenantId));
    expect(second?.slug).toBe('acme');
    expect(tenantRepoMock.findBySlugLean).toHaveBeenCalledTimes(1);
  });

  it('authorizes On-Demand TLS only for verified domains and guards primary/delete rules', async () => {
    const tenantId = new Types.ObjectId();
    const unverifiedDomain: any = {
      _id: new Types.ObjectId(),
      tenant_id: tenantId,
      host: 'pending.acme.com',
      type: DomainType.CUSTOM,
      is_primary: false,
      dns_verified: false,
    };
    const verifiedDomain: any = {
      _id: new Types.ObjectId(),
      tenant_id: tenantId,
      host: 'learn.acme.com',
      type: DomainType.CUSTOM,
      is_primary: false,
      dns_verified: true,
    };

    const tenantRepoMock: any = {
      findDomainByHostLean: jest.fn(async (host: string) => {
        if (host === 'pending.acme.com') return unverifiedDomain;
        if (host === 'learn.acme.com') return verifiedDomain;
        return null;
      }),
      findByIdLean: jest.fn(async () => ({
        _id: tenantId,
        slug: 'acme',
        name: 'Acme',
        status: TenantStatus.ACTIVE,
        settings: {},
      })),
      findBySlugLean: jest.fn(async () => null),
      findDomainByIdAndTenant: jest.fn(async (_tId: string, dId: string) =>
        dId === String(unverifiedDomain._id)
          ? unverifiedDomain
          : verifiedDomain,
      ),
      clearPrimaryFlags: jest.fn(async () => ({})),
      saveDomain: jest.fn(async (doc: any) => doc),
      findDomainsByTenantLean: jest.fn(async () => [verifiedDomain]),
      deleteDomainInTenant: jest.fn(async () => verifiedDomain),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const pendingTls = await service.checkTlsAllowed('pending.acme.com');
    expect(pendingTls.allowed).toBe(false);

    const verifiedTls = await service.checkTlsAllowed('learn.acme.com');
    expect(verifiedTls.allowed).toBe(true);
    expect(verifiedTls.tenantId).toBe(String(tenantId));

    await expect(
      service.setPrimaryDomain(String(tenantId), String(unverifiedDomain._id)),
    ).rejects.toThrow(BadRequestException);

    const promoted = await service.setPrimaryDomain(
      String(tenantId),
      String(verifiedDomain._id),
    );
    expect(promoted.primaryDomain.is_primary).toBe(true);

    // Cannot delete primary domain
    await expect(
      service.removeCustomDomain(String(tenantId), String(verifiedDomain._id)),
    ).rejects.toThrow(BadRequestException);

    // Non-primary custom domain can be removed
    const removed = await service.removeCustomDomain(
      String(tenantId),
      String(unverifiedDomain._id),
    );
    expect(removed.deleted).toBe(true);
  });

  it('syncs custom domains with VercelDomainsService when enabled', async () => {
    const tenantId = new Types.ObjectId();
    const domainId = new Types.ObjectId();
    let storedDomain: any = null;

    const tenantRepoMock: any = {
      findDomainByHostLean: jest.fn(async () => storedDomain),
      createDomain: jest.fn(async (payload: any) => {
        storedDomain = { _id: domainId, ...payload };
        return storedDomain;
      }),
      findDomainByIdAndTenant: jest.fn(async () => storedDomain),
      saveDomain: jest.fn(async (doc: any) => {
        storedDomain = doc;
        return doc;
      }),
      deleteDomainInTenant: jest.fn(async () => storedDomain),
    };

    const vercelMock: any = {
      isEnabled: jest.fn(() => true),
      addDomainToProject: jest.fn(async () => ({
        verified: false,
        misconfigured: true,
        cnameTarget: 'cname.vercel-dns-017.com',
        externalChallenges: [
          {
            type: 'TXT',
            host: '_vercel.thecoder.in',
            value: 'vc-domain-verify=learn.thecoder.in,xyz',
          },
        ],
      })),
      verifyDomainOnProject: jest
        .fn()
        .mockResolvedValueOnce({
          verified: true,
          misconfigured: true,
          cnameTarget: 'cname.vercel-dns-017.com',
          externalChallenges: [],
        })
        .mockResolvedValueOnce({
          verified: true,
          misconfigured: false,
          cnameTarget: 'cname.vercel-dns-017.com',
          externalChallenges: [],
        }),
      removeDomainFromProject: jest.fn(async () => undefined),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.billionlogic.com' }),
      vercelMock,
    );

    const added = await service.addCustomDomain(String(tenantId), {
      host: 'learn.thecoder.in',
      isPrimary: false,
    });
    expect(added.providerMode).toBe('vercel');
    expect(added.dnsInstructions.cnameTarget).toBe('cname.vercel-dns-017.com');
    expect(added.dnsInstructions.externalChallenges).toHaveLength(1);

    mockResolveTxt.mockResolvedValue([[added.dnsInstructions.txtRecordValue]]);

    await expect(
      service.verifyCustomDomain(String(tenantId), String(domainId)),
    ).rejects.toThrow(/does not point to "cname\.vercel-dns-017\.com"/i);

    const verified = await service.verifyCustomDomain(
      String(tenantId),
      String(domainId),
    );
    expect(verified.verified).toBe(true);
    expect(verified.domain.dns_verified).toBe(true);

    await service.removeCustomDomain(String(tenantId), String(domainId));
    expect(vercelMock.removeDomainFromProject).toHaveBeenCalledWith(
      'learn.thecoder.in',
    );
  });

  it('reconciles stale .openlms.local subdomain hosts when PLATFORM_BASE_DOMAIN changes', async () => {
    const tenantId = new Types.ObjectId();
    const subdomainDoc: any = {
      _id: new Types.ObjectId(),
      tenant_id: tenantId,
      host: 'thecoder.openlms.local',
      type: DomainType.SUBDOMAIN,
      is_primary: true,
      dns_verified: true,
    };

    const tenantRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: tenantId,
        slug: 'thecoder',
        name: 'The Coder',
        status: TenantStatus.ACTIVE,
      })),
      findDomainsByTenantLean: jest.fn(async () => [subdomainDoc]),
      findDomainByHostLean: jest.fn(async () => null),
      updateSubdomainHost: jest.fn(async () => ({
        ...subdomainDoc,
        host: 'thecoder.openlms.billionlogic.com',
      })),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.billionlogic.com' }),
    );

    const details = await service.getTenantDetails(String(tenantId));
    expect(tenantRepoMock.updateSubdomainHost).toHaveBeenCalledWith(
      String(subdomainDoc._id),
      'thecoder.openlms.billionlogic.com',
    );
    expect(details.domains[0].host).toBe('thecoder.openlms.billionlogic.com');
    expect(details.cnameTarget).toBe('cname.openlms.billionlogic.com');
  });

  it('respects CUSTOM_DOMAINS_ENABLED, CUSTOM_DOMAIN_CNAME_TARGET, and VERCEL_EDGE_ROUTING_ENABLED per plan', async () => {
    const tenantId = new Types.ObjectId();
    let plan: string = TenantPlan.PLATINUM;

    const tenantRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: tenantId,
        slug: 'thecoder',
        name: 'The Coder',
        plan,
        status: TenantStatus.ACTIVE,
      })),
      findDomainsByTenantLean: jest.fn(async () => [
        {
          _id: new Types.ObjectId(),
          tenant_id: tenantId,
          host: 'thecoder.classroot.in',
          type: DomainType.SUBDOMAIN,
          is_primary: true,
          dns_verified: true,
        },
      ]),
      findDomainByHostLean: jest.fn(async () => null),
      createDomain: jest.fn(async (doc: any) => ({
        _id: new Types.ObjectId(),
        ...doc,
      })),
    };

    const vercelMock: any = {
      isEnabled: jest.fn(() => true),
      addDomainToProject: jest.fn(async () => ({
        verified: false,
        misconfigured: true,
        cnameTarget: 'edge.custom-vercel.example',
        externalChallenges: [],
      })),
    };

    // 1. Open-source / VPS mode: CUSTOM_DOMAINS_ENABLED=true, VERCEL_EDGE_ROUTING_ENABLED=false, custom CNAME target
    const openSourceService = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        CUSTOM_DOMAINS_ENABLED: 'true',
        CUSTOM_DOMAIN_CNAME_TARGET: 'edge.myacademy.org',
        VERCEL_EDGE_ROUTING_ENABLED: 'false',
      }),
      vercelMock,
    );

    const ossDetails = await openSourceService.getTenantDetails(
      String(tenantId),
    );
    expect(ossDetails.providerMode).toBe('standard');
    expect(ossDetails.cnameTarget).toBe('edge.myacademy.org');
    expect(ossDetails.vercelEdgeRoutingEnabled).toBe(false);

    const ossDomain = await openSourceService.addCustomDomain(
      String(tenantId),
      {
        host: 'learn.acme.org',
        isPrimary: false,
      },
    );
    expect(ossDomain.providerMode).toBe('standard');
    expect(ossDomain.dnsInstructions.cnameTarget).toBe('edge.myacademy.org');
    expect(vercelMock.addDomainToProject).not.toHaveBeenCalled();

    // 2. Vercel Edge enabled via env: Platinum uses Vercel, Starter uses custom CNAME
    const vercelEnabledService = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        CUSTOM_DOMAINS_ENABLED: 'true',
        CUSTOM_DOMAIN_CNAME_TARGET: 'vps.classroot.in',
        VERCEL_EDGE_ROUTING_ENABLED: 'true',
      }),
      vercelMock,
    );

    const platDetails = await vercelEnabledService.getTenantDetails(
      String(tenantId),
    );
    expect(platDetails.providerMode).toBe('vercel');
    expect(platDetails.vercelEdgeRoutingEnabled).toBe(true);

    plan = TenantPlan.STARTER;
    const starterDetails = await vercelEnabledService.getTenantDetails(
      String(tenantId),
    );
    expect(starterDetails.providerMode).toBe('standard');
    expect(starterDetails.cnameTarget).toBe('vps.classroot.in');

    // 3. CUSTOM_DOMAINS_ENABLED=false blocks custom domains and hides section flag
    const disabledDomainsService = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        CUSTOM_DOMAINS_ENABLED: 'false',
      }),
    );

    const usage = await disabledDomainsService.getTenantUsage(String(tenantId));
    expect(usage.customDomainsEnabled).toBe(false);
    await expect(
      disabledDomainsService.addCustomDomain(String(tenantId), {
        host: 'learn.disabled.org',
        isPrimary: false,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('does not expose paid student packs after the account subscription expires', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    const tenantId = new Types.ObjectId();
    const expiredAt = new Date(Date.now() - 1000);
    const service = new TenantService(
      {
        findByOwnerAllLean: jest
          .fn()
          .mockResolvedValue([
            { _id: tenantId, name: 'Academy', slug: 'academy' },
          ]),
        countCoursesByTenant: jest.fn().mockResolvedValue(0),
        countVideosByTenant: jest.fn().mockResolvedValue(0),
        sumVideoStorageBytesByTenant: jest.fn().mockResolvedValue(2 * 1024 ** 3),
      } as any,
      { listUserMemberships: jest.fn().mockResolvedValue([]) } as any,
      {} as any,
      cacheService,
      new ConfigService({}),
      undefined,
      undefined,
      {
        findByIdLean: jest.fn().mockResolvedValue({
          _id: ownerId,
          entitled_plan: TenantPlan.PRO,
          entitled_plan_expires_at: new Date(Date.now() + 86400000),
        }),
      } as any,
      {
        getDefaultPlanKey: jest.fn().mockResolvedValue('free'),
        getPlanEntitlements: jest
          .fn()
          .mockImplementation(
            async (plan: keyof typeof PLANS) => PLANS[plan] ?? PLANS.free,
          ),
      } as any,
      {
        findByOwner: jest.fn().mockResolvedValue({
          status: 'active',
          plan_id: 'pro',
          billing_cycle: 'annual',
          extra_student_packs: 3,
          current_period_start: new Date(Date.now() - 86400000),
          current_period_end: expiredAt,
        }),
      } as any,
      {
        getUsage: jest.fn().mockResolvedValue({
          used: 0,
          quotaWarningLevel: 0,
        }),
      } as any,
    );

    const result = await service.getWorkspaceQuotas(ownerId);

    expect(result.subscription).toMatchObject({
      planId: 'free',
      status: 'expired',
      extraStudentPacks: 0,
    });
    expect(result.academies[0].activeStudentsMax).toBe(25);
  });

  it('uses CUSTOM_DOMAIN_TXT_PREFIX and blocks adding a second custom domain when one is already active', async () => {
    const tenantId = new Types.ObjectId();
    let tenantDomains: Array<Record<string, any>> = [
      {
        _id: new Types.ObjectId(),
        host: 'thecoder.classroot.in',
        type: 'subdomain',
        is_primary: true,
        dns_verified: true,
        ssl_status: SslStatus.ACTIVE,
      },
    ];

    const service = new TenantService(
      {
        findByIdLean: jest.fn(async () => ({
          _id: tenantId,
          slug: 'thecoder',
          plan: TenantPlan.STARTER,
        })),
        findDomainsByTenantLean: jest.fn(async () => tenantDomains),
        findDomainByHostLean: jest.fn(async () => null),
        createDomain: jest.fn(async (doc: any) => ({
          _id: new Types.ObjectId(),
          ...doc,
        })),
      } as any,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        CUSTOM_DOMAINS_ENABLED: 'true',
        CUSTOM_DOMAIN_TXT_PREFIX: 'classroot',
      }),
    );

    const added = await service.addCustomDomain(String(tenantId), {
      host: 'learn.thecoder.in',
      isPrimary: false,
    });
    expect(added.dnsInstructions.txtRecordName).toBe(
      '_classroot.learn.thecoder.in',
    );
    expect(added.dnsInstructions.txtRecordValue).toMatch(
      /^classroot-verify=/,
    );

    const details = await service.getTenantDetails(String(tenantId));
    expect(details.txtRecordPrefix).toBe('classroot');

    // Once one custom domain is active & SSL active, adding another is blocked
    tenantDomains = [
      ...tenantDomains,
      {
        _id: new Types.ObjectId(),
        host: 'learn.thecoder.in',
        type: 'custom',
        is_primary: false,
        dns_verified: true,
        ssl_status: SslStatus.ACTIVE,
      },
    ];

    await expect(
      service.addCustomDomain(String(tenantId), {
        host: 'academy.thecoder.in',
        isPrimary: false,
      }),
    ).rejects.toThrow(ConflictException);
  });
});
