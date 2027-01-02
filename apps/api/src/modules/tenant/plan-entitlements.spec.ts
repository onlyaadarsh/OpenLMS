import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  CompletionRule,
  CourseAccessType,
  TenantAccountType,
  TenantPlan,
  TenantStatus,
} from '@openlms/types';
import { CacheService } from '../cache/cache.service';
import { CourseService } from '../course/service/course.service';
import { VideoService } from '../video/service/video.service';
import { TenantService } from './tenant.service';

describe('Plan entitlements & tiered routing', () => {
  let cacheService: CacheService;

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('enforces 1 course max on DEMO plan in CourseService', async () => {
    const tenantId = new Types.ObjectId().toHexString();
    const instructorId = new Types.ObjectId().toHexString();

    const courseRepo: any = {
      countByTenant: jest.fn(async () => 1),
      findBySlug: jest.fn(async () => null),
      createCourse: jest.fn(),
    };
    const tenantRepo: any = {
      findByIdLean: jest.fn(async () => ({
        _id: tenantId,
        plan: TenantPlan.DEMO,
      })),
    };

    const service = new CourseService(
      courseRepo,
      cacheService,
      undefined,
      tenantRepo,
    );

    await expect(
      service.createCourse(tenantId, instructorId, {
        title: 'Second Course',
        description: 'Demo course overflow check',
        category: 'General',
        level: 'beginner',
        language: 'en',
        accessType: CourseAccessType.FREE,
        price: 0,
        currency: 'INR',
        certificateEnabled: true,
        completionRule: CompletionRule.ALL_LESSONS,
        tags: [],
        currencyPrices: {},
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(courseRepo.createCourse).not.toHaveBeenCalled();
  });

  it('enforces 1 GB total video storage cap on DEMO/FREE plan in VideoService', async () => {
    const tenantId = new Types.ObjectId().toHexString();
    const userId = new Types.ObjectId().toHexString();
    const MiB = 1024 * 1024;
    let usedBytes = 0;

    const videoRepo: any = {
      sumStorageBytesByTenant: jest.fn(async () => usedBytes),
      create: jest.fn(async (doc: any) => ({
        toObject: () => doc,
      })),
    };
    const tenantRepo: any = {
      findByIdLean: jest.fn(async () => ({
        _id: tenantId,
        plan: TenantPlan.DEMO,
      })),
    };
    const storageMock: any = {
      initiateMultipartUpload: jest.fn(async ({ key }: { key: string }) => ({
        key,
        uploadId: 'upl-1',
        uploadMode: 's3_multipart',
      })),
      buildTenantKey: jest.fn((_t: string, prefix: string, name: string) => `${prefix}/${name}`),
    };

    const service = new VideoService(
      new ConfigService({}),
      videoRepo,
      {} as any,
      {} as any,
      {} as any,
      storageMock,
      cacheService,
      tenantRepo,
    );

    // Single video > 100 MB is allowed as long as total storage stays within 1 GB
    const allowed = await service.initiateUpload(tenantId, userId, {
      title: 'Long Intro Video',
      fileName: 'lecture.mp4',
      contentType: 'video/mp4',
      sizeBytes: 250 * MiB,
    });
    expect(allowed.video.sourceSizeBytes).toBe(250 * MiB);

    // Pushing past the 1 GB total cap fails with PLAN_LIMIT_REACHED
    usedBytes = 900 * MiB;
    await expect(
      service.initiateUpload(tenantId, userId, {
        title: 'Overflow Video',
        fileName: 'lecture-2.mp4',
        contentType: 'video/mp4',
        sizeBytes: 200 * MiB,
      }),
    ).rejects.toThrow(/1 GB/i);
  });

  it('routes Starter custom domains to Cloudflare VPS and Pro/Platinum to Vercel + Cloudflare CNAME', async () => {
    const tenantId = new Types.ObjectId();
    const tenantDoc: any = {
      _id: tenantId,
      name: 'The Coder',
      slug: 'thecoder',
      plan: TenantPlan.STARTER,
      status: TenantStatus.ACTIVE,
      save: jest.fn(),
    };

    const tenantRepo: any = {
      findByIdLean: jest.fn(async () => tenantDoc),
      findByIdDoc: jest.fn(async () => tenantDoc),
      findDomainsByTenantLean: jest.fn(async () => []),
      findDomainByHostLean: jest.fn(async () => null),
      createDomain: jest.fn(async (payload: any) => ({
        _id: new Types.ObjectId(),
        ...payload,
      })),
      saveTenant: jest.fn(async (doc: any) => doc),
    };

    const vercelMock: any = {
      isEnabled: jest.fn(() => true),
      addDomainToProject: jest.fn(async () => ({
        verified: true,
        misconfigured: false,
        cnameTarget: 'cname.vercel-dns.com',
        externalChallenges: [],
      })),
      removeDomainFromProject: jest.fn(async () => undefined),
    };

    const cloudflareMock: any = {
      isEnabled: jest.fn(() => true),
      addCustomHostname: jest.fn(async () => ({
        hostnameId: 'cf-host-1',
        status: 'pending_validation',
      })),
      ensureVercelEdgeSubdomain: jest.fn(async () => ({
        recordId: 'cf-dns-1',
        target: 'cname.vercel-dns.com',
      })),
      removeDnsRecord: jest.fn(async () => undefined),
    };

    const service = new TenantService(
      tenantRepo,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'classroot.in' }),
      vercelMock,
      cloudflareMock,
    );

    // Starter goes to Cloudflare for SaaS (NOT Vercel)
    const starterDomain = await service.addCustomDomain(String(tenantId), {
      host: 'learn.starter.in',
      isPrimary: false,
    });
    expect(starterDomain.providerMode).toBe('cloudflare');
    expect(starterDomain.dnsInstructions.cnameTarget).toBe(
      'cname.classroot.in',
    );
    expect(cloudflareMock.addCustomHostname).toHaveBeenCalledWith(
      'learn.starter.in',
    );
    expect(vercelMock.addDomainToProject).not.toHaveBeenCalled();

    // Upgrading to Pro switches edge routing to Vercel + Cloudflare subdomain CNAME
    await service.applyPlanChange(String(tenantId), TenantPlan.PRO);
    expect(cloudflareMock.ensureVercelEdgeSubdomain).toHaveBeenCalledWith(
      'thecoder.classroot.in',
    );
    expect(vercelMock.addDomainToProject).toHaveBeenCalledWith(
      'thecoder.classroot.in',
    );
    expect(tenantDoc.edge_routing_provider).toBe('vercel');

    // Downgrading back to Starter cleans up Vercel & Cloudflare DNS override
    await service.applyPlanChange(String(tenantId), TenantPlan.STARTER);
    expect(vercelMock.removeDomainFromProject).toHaveBeenCalledWith(
      'thecoder.classroot.in',
    );
    expect(cloudflareMock.removeDnsRecord).toHaveBeenCalledWith('cf-dns-1');
    expect(tenantDoc.edge_routing_provider).toBe('vps');
  });

  it('forces DEMO plan when tenant is created from openlms.billionlogic.com showcase host', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    let createdTenantPayload: any = null;
    const tenantDoc: any = {
      _id: new Types.ObjectId(),
      slug: 'sandbox-acad',
      name: 'Sandbox Academy',
      plan: TenantPlan.DEMO,
    };

    const tenantRepo: any = {
      findBySlugLean: jest.fn(async () => null),
      createTenant: jest.fn(async (payload: any) => {
        createdTenantPayload = payload;
        return tenantDoc;
      }),
      createDomain: jest.fn(async (payload: any) => payload),
      saveTenant: jest.fn(async (doc: any) => doc),
    };

    const service = new TenantService(
      tenantRepo,
      { ensureMembership: jest.fn(async () => undefined) } as any,
      {
        provisionDefaultTheme: jest.fn(async () => ({
          _id: new Types.ObjectId(),
        })),
      } as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        SHOWCASE_DEMO_HOSTS: 'openlms.billionlogic.com',
        VERCEL_EDGE_ROUTING_ENABLED: 'true',
      }),
    );

    await service.createTenant(
      ownerId,
      {
        name: 'Sandbox Academy',
        slug: 'sandbox-acad',
        accountType: TenantAccountType.INDIVIDUAL,
      },
      {
        plan: TenantPlan.PRO,
        requestOriginHost: 'openlms.billionlogic.com',
      },
    );

    expect(createdTenantPayload.plan).toBe(TenantPlan.FREE);
  });

  it('inherits user entitled_plan on createTenant when creating from SaaS onboarding', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    let createdTenantPayload: any = null;
    const tenantDoc: any = {
      _id: new Types.ObjectId(),
      slug: 'paid-academy',
      name: 'Paid Academy',
      plan: TenantPlan.PRO,
    };

    const tenantRepo: any = {
      findBySlugLean: jest.fn(async () => null),
      createTenant: jest.fn(async (payload: any) => {
        createdTenantPayload = payload;
        return tenantDoc;
      }),
      createDomain: jest.fn(async (payload: any) => payload),
      saveTenant: jest.fn(async (doc: any) => doc),
    };

    const userRepo: any = {
      findByIdLean: jest.fn(async () => ({
        _id: ownerId,
        entitled_plan: TenantPlan.PRO,
      })),
    };

    const service = new TenantService(
      tenantRepo,
      { ensureMembership: jest.fn(async () => undefined) } as any,
      {
        provisionDefaultTheme: jest.fn(async () => ({
          _id: new Types.ObjectId(),
        })),
      } as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        SHOWCASE_DEMO_HOSTS: 'openlms.billionlogic.com',
        VERCEL_EDGE_ROUTING_ENABLED: 'true',
      }),
      undefined,
      undefined,
      userRepo,
    );

    await service.createTenant(
      ownerId,
      {
        name: 'Paid Academy',
        slug: 'paid-academy',
        accountType: TenantAccountType.INDIVIDUAL,
      },
      {
        requestOriginHost: 'app.classroot.in',
      },
    );

    expect(createdTenantPayload.plan).toBe(TenantPlan.PRO);
    expect(createdTenantPayload.edge_routing_provider).toBe('vercel');
  });

  it('enforces maxAcademies per account (Starter=1, Pro=2, Platinum=3) when creating workspaces', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    const cases: Array<{
      plan: TenantPlan;
      ownedCount: number;
      shouldThrow: boolean;
    }> = [
      { plan: TenantPlan.DEMO, ownedCount: 1, shouldThrow: true },
      { plan: TenantPlan.STARTER, ownedCount: 1, shouldThrow: true },
      { plan: TenantPlan.PRO, ownedCount: 1, shouldThrow: false },
      { plan: TenantPlan.PRO, ownedCount: 2, shouldThrow: true },
      { plan: TenantPlan.PLATINUM, ownedCount: 2, shouldThrow: false },
      { plan: TenantPlan.PLATINUM, ownedCount: 3, shouldThrow: true },
    ];

    for (const [idx, tc] of cases.entries()) {
      const tenantDoc: any = {
        _id: new Types.ObjectId(),
        slug: `acad-${idx}`,
        name: `Academy ${idx}`,
        plan: tc.plan,
      };
      const service = new TenantService(
        {
          findBySlugLean: jest.fn(async () => null),
          countTenantsByOwner: jest.fn(async () => tc.ownedCount),
          createTenant: jest.fn(async () => tenantDoc),
          createDomain: jest.fn(async (d: any) => d),
          saveTenant: jest.fn(async (d: any) => d),
        } as any,
        { ensureMembership: jest.fn(async () => undefined) } as any,
        {
          provisionDefaultTheme: jest.fn(async () => ({
            _id: new Types.ObjectId(),
          })),
        } as any,
        cacheService,
        new ConfigService({
          PLATFORM_BASE_DOMAIN: 'classroot.in',
          SAAS_PLANS_ENABLED: 'true',
        }),
        undefined,
        undefined,
        {
          findByIdLean: jest.fn(async () => ({
            _id: ownerId,
            entitled_plan: tc.plan,
          })),
        } as any,
      );

      const call = service.createTenant(
        ownerId,
        {
          name: `Academy ${idx}`,
          slug: `acad-${idx}`,
          accountType: TenantAccountType.INDIVIDUAL,
        },
        { requestOriginHost: 'app.classroot.in' },
      );

      if (tc.shouldThrow) {
        await expect(call).rejects.toThrow(ForbiddenException);
      } else {
        const res = await call;
        expect(res.tenant.slug).toBe(`acad-${idx}`);
      }
    }
  });

  it('auto-pauses overflow academies on downgrade, supports slot swap, and reactivates on upgrade', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    const docs: any[] = [
      {
        _id: new Types.ObjectId(),
        slug: 'acad-1',
        owner_user_id: new Types.ObjectId(ownerId),
        plan: TenantPlan.PLATINUM,
        status: TenantStatus.ACTIVE,
        edge_routing_provider: 'vercel',
        createdAt: new Date('2026-01-01T00:00:00Z'),
      },
      {
        _id: new Types.ObjectId(),
        slug: 'acad-2',
        owner_user_id: new Types.ObjectId(ownerId),
        plan: TenantPlan.PLATINUM,
        status: TenantStatus.ACTIVE,
        edge_routing_provider: 'vercel',
        createdAt: new Date('2026-01-02T00:00:00Z'),
      },
      {
        _id: new Types.ObjectId(),
        slug: 'acad-3',
        owner_user_id: new Types.ObjectId(ownerId),
        plan: TenantPlan.PLATINUM,
        status: TenantStatus.ACTIVE,
        edge_routing_provider: 'vercel',
        createdAt: new Date('2026-01-03T00:00:00Z'),
      },
    ];

    let ownerEntitledPlan: TenantPlan = TenantPlan.STARTER;
    const tenantRepoMock: any = {
      findByOwnerAllLean: jest.fn(async () => docs.map((d) => ({ ...d }))),
      findByIdDoc: jest.fn(async (id: string) => {
        const found = docs.find((d) => String(d._id) === id);
        return found || null;
      }),
      findByIdLean: jest.fn(async (id: string) => {
        const found = docs.find((d) => String(d._id) === id);
        return found ? { ...found } : null;
      }),
      findDomainsByTenantLean: jest.fn(async () => []),
      saveTenant: jest.fn(async (doc: any) => doc),
    };

    const userRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: ownerId,
        entitled_plan: ownerEntitledPlan,
      })),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'classroot.in',
        SAAS_PLANS_ENABLED: 'true',
      }),
      undefined,
      undefined,
      userRepoMock,
    );

    // 1. Downgrade Platinum (3) -> Starter (1): oldest stays active, #2 & #3 pause
    await service.reconcileOwnerWorkspaces(ownerId, {
      plan: TenantPlan.STARTER,
    });
    expect(docs[0].status).toBe(TenantStatus.ACTIVE);
    expect(docs[0].suspended_reason).toBeUndefined();
    expect(docs[1].status).toBe(TenantStatus.SUSPENDED);
    expect(docs[1].suspended_reason).toBe('plan_limit');
    expect(docs[2].status).toBe(TenantStatus.SUSPENDED);
    expect(docs[2].suspended_reason).toBe('plan_limit');

    // 2. Owner swaps active academy to acad-2 while on Starter
    await service.activateOwnedWorkspace(ownerId, String(docs[1]._id));
    expect(docs[1].status).toBe(TenantStatus.ACTIVE);
    expect(docs[1].suspended_reason).toBeUndefined();
    expect(docs[0].status).toBe(TenantStatus.SUSPENDED);
    expect(docs[0].suspended_reason).toBe('plan_limit');
    expect(docs[2].status).toBe(TenantStatus.SUSPENDED);

    // 3. Upgrade back to Platinum (3): all 3 reactivate automatically
    ownerEntitledPlan = TenantPlan.PLATINUM;
    await service.reconcileOwnerWorkspaces(ownerId, {
      plan: TenantPlan.PLATINUM,
    });
    expect(docs.every((d) => d.status === TenantStatus.ACTIVE)).toBe(true);
    expect(docs.every((d) => d.suspended_reason === undefined)).toBe(true);
  });

  it('allows unlimited academies and un-pauses plan-limited tenants when SAAS_PLANS_ENABLED is false', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    const docs: any[] = [
      {
        _id: new Types.ObjectId(),
        name: 'Academy One',
        slug: 'oss-one',
        owner_user_id: new Types.ObjectId(ownerId),
        plan: TenantPlan.DEMO,
        status: TenantStatus.ACTIVE,
        suspended_reason: undefined,
      },
      {
        _id: new Types.ObjectId(),
        name: 'Academy Two',
        slug: 'oss-two',
        owner_user_id: new Types.ObjectId(ownerId),
        plan: TenantPlan.DEMO,
        status: TenantStatus.SUSPENDED,
        suspended_reason: 'plan_limit',
      },
      {
        _id: new Types.ObjectId(),
        name: 'Admin Banned',
        slug: 'oss-banned',
        owner_user_id: new Types.ObjectId(ownerId),
        plan: TenantPlan.DEMO,
        status: TenantStatus.SUSPENDED,
        suspended_reason: 'admin',
      },
    ];

    const tenantRepoMock: any = {
      findByOwnerAllLean: jest.fn(async () => docs.map((d) => ({ ...d }))),
      findByIdDoc: jest.fn(async (id: string) =>
        docs.find((d) => String(d._id) === id),
      ),
      saveTenant: jest.fn(async (doc: any) => doc),
      findDomainsByTenantLean: jest.fn().mockResolvedValue([]),
      findBySlugLean: jest.fn().mockResolvedValue(null),
      countTenantsByOwner: jest.fn().mockResolvedValue(3),
      createTenant: jest.fn(async (payload: any) => ({
        _id: new Types.ObjectId(),
        ...payload,
      })),
      createDomain: jest.fn(async (payload: any) => payload),
    };

    const service = new TenantService(
      tenantRepoMock,
      { ensureMembership: jest.fn() } as any,
      {
        provisionDefaultTheme: jest
          .fn()
          .mockResolvedValue({ _id: new Types.ObjectId() }),
      } as any,
      cacheService,
      new ConfigService({
        PLATFORM_BASE_DOMAIN: 'openlms.local',
        SAAS_PLANS_ENABLED: 'false',
      }),
    );

    await service.reconcileOwnerWorkspaces(ownerId);
    expect(docs[0].status).toBe(TenantStatus.ACTIVE);
    expect(docs[1].status).toBe(TenantStatus.ACTIVE);
    expect(docs[1].suspended_reason).toBeUndefined();
    expect(docs[2].status).toBe(TenantStatus.SUSPENDED);
    expect(docs[2].suspended_reason).toBe('admin');

    const created = await service.createTenant(ownerId, {
      name: 'Academy Four',
      slug: 'oss-four',
      accountType: TenantAccountType.INDIVIDUAL,
    });
    expect(created.tenant.slug).toBe('oss-four');
    expect(tenantRepoMock.countTenantsByOwner).not.toHaveBeenCalled();
  });
});
