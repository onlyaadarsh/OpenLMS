import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { OrderState } from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { PlatformBillingService } from 'src/modules/platform-billing/platform-billing.service';
import { PlanCatalogService } from './plan-catalog.service';

describe('PlanCatalogService (config -> DB sync)', () => {
  let cacheService: CacheService;
  let tmpDir: string;

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openlms-plans-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('syncs canonical and custom config plans and feeds checkout pricing', async () => {
    const configPath = path.join(tmpDir, 'plans.custom.json');
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        version: 1,
        plans: [
          {
            plan: 'free-trial',
            label: 'Free Sandbox',
            tagline: 'Try one academy free',
            rank: 0,
            isDefault: true,
            isPublic: true,
            monthlyPriceInr: 0,
            monthlyPriceUsd: 0,
            maxAcademies: 1,
            maxCourses: 2,
            maxVideos: 10,
            maxVideoBytes: 200 * 1024 * 1024,
            customDomains: false,
            edgeHosting: false,
            hostingTarget: 'vps',
            features: ['1 free sandbox academy'],
          },
          {
            plan: 'growth',
            label: 'Growth Custom',
            tagline: 'Custom tier from plans.config.json',
            rank: 1,
            badgeText: 'Best Value',
            isDefault: false,
            isPublic: true,
            monthlyPriceInr: 1999,
            monthlyPriceUsd: 25,
            maxAcademies: 4,
            maxCourses: 40,
            maxVideos: 200,
            maxVideoBytes: 2 * 1024 * 1024 * 1024,
            customDomains: true,
            edgeHosting: true,
            hostingTarget: 'vercel',
            features: ['Up to 4 academies', 'Custom Growth price ₹1,999'],
          },
          {
            plan: 'internal-vip',
            label: 'Internal VIP',
            tagline: 'Hidden tier',
            rank: 2,
            isPublic: false,
            monthlyPriceInr: 0,
            monthlyPriceUsd: 0,
            maxAcademies: 10,
            maxCourses: null,
            maxVideos: null,
            maxVideoBytes: 5 * 1024 * 1024 * 1024,
            customDomains: true,
            edgeHosting: true,
            hostingTarget: 'vercel',
            features: ['Private invite tier'],
          },
        ],
      }),
    );

    const dbRows = new Map<string, Record<string, any>>([
      [
        'starter',
        {
          key: 'starter',
          label: 'Starter',
          tagline: 'Legacy tier',
          rank: 1,
          is_public: true,
          is_active: true,
          monthly_price_inr: 999,
          monthly_price_usd: 12,
          max_academies: 1,
          max_courses: 10,
          max_videos: 50,
          max_video_bytes: 2 * 1024 * 1024 * 1024,
          custom_domains: true,
          edge_hosting: false,
          hosting_target: 'vps',
          features: [],
        },
      ],
    ]);

    const planModelMock: any = {
      updateOne: jest.fn(async ({ key }: { key: string }, update: any) => {
        dbRows.set(key, { ...update.$set });
      }),
      updateMany: jest.fn(async (filter: any, update: any) => {
        const excluded = new Set<string>(filter?.key?.$nin || []);
        for (const [key, row] of dbRows.entries()) {
          if (!excluded.has(key)) {
            dbRows.set(key, { ...row, ...update.$set });
          }
        }
      }),
      find: jest.fn((query: any) => {
        const rows = Array.from(dbRows.values())
          .filter((r) => (query?.is_active ? r.is_active !== false : true))
          .sort((a, b) => Number(a.rank) - Number(b.rank));
        return {
          sort: () => ({
            lean: () => ({
              exec: async () => rows,
            }),
          }),
        };
      }),
    };

    const catalogService = new PlanCatalogService(
      planModelMock,
      new ConfigService({ PLATFORM_PLANS_CONFIG_PATH: configPath }),
      cacheService,
    );

    const syncResult = await catalogService.syncFromConfig();
    expect(syncResult).toMatchObject({
      source: 'config_file',
      configPath,
      syncedCount: 7,
    });
    expect(dbRows.get('starter')?.is_active).toBe(true);
    expect(dbRows.get('starter')?.is_public).toBe(true);

    const publicPlans = await catalogService.listPublicPlans();
    expect(publicPlans.map((p) => p.plan)).toEqual(
      expect.arrayContaining([
        'free',
        'starter',
        'pro',
        'scale',
        'free-trial',
        'growth',
      ]),
    );
    expect(publicPlans.map((p) => p.plan)).not.toContain('internal-vip');
    expect(publicPlans.find((p) => p.plan === 'growth')?.badgeText).toBe(
      'Best Value',
    );

    const growth = await catalogService.getPlanEntitlements('growth');
    expect(growth.maxAcademies).toBe(4);
    expect(growth.monthlyPriceInr).toBe(1999);
    expect(await catalogService.getDefaultPlanKey()).toBe('free');

    const adapterCreateCheckout = jest.fn(async () => ({
      providerOrderId: 'manual_ord_1',
      initialStatus: OrderState.CREATED,
      action: { type: 'redirect', url: 'https://checkout.test/1' },
    }));
    const billingService = new PlatformBillingService(
      { create: jest.fn(async (doc: any) => doc) } as any,
      {
        getAdapter: jest.fn(() => ({ createCheckout: adapterCreateCheckout })),
      } as any,
      {} as any,
      {} as any,
      new ConfigService({ PLATFORM_BILLING_PROVIDER: 'manual' }),
      undefined,
      catalogService,
    );

    const billingPlans = await billingService.listPlans();
    expect(billingPlans.plans.map((p) => p.plan)).toEqual(
      expect.arrayContaining([
        'free',
        'starter',
        'pro',
        'scale',
        'free-trial',
        'growth',
      ]),
    );
    expect(billingPlans.plans.map((p) => p.plan)).not.toContain('internal-vip');

    const checkout = await billingService.createSubscriptionCheckout({
      plan: 'growth',
      customerEmail: 'founder@acme.in',
      provider: 'manual',
    });
    expect(checkout.amount).toBe(2358.82);
    expect(checkout.currency).toBe('INR');
    expect(adapterCreateCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        courseId: 'plan:growth',
        amount: 2358.82,
      }),
    );
  });

  it('allows plans.config.json to override canonical plan storage caps and detects alias collisions', async () => {
    const configPath = path.join(tmpDir, 'plans.override.json');
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        version: 1,
        plans: [
          {
            plan: 'starter',
            label: 'Starter Custom',
            tagline: 'Custom storage cap',
            rank: 1,
            monthlyPriceInr: 999,
            monthlyPriceUsd: 0,
            maxAcademies: 1,
            maxCourses: 12,
            maxVideoStorageBytes: 30 * 1024 ** 3,
            customDomains: true,
            edgeHosting: false,
            hostingTarget: 'vps',
            features: ['30 GB video storage'],
          },
          {
            plan: 'enterprise-unlimited',
            label: 'Enterprise Unlimited',
            tagline: 'Unlimited storage',
            rank: 4,
            monthlyPriceInr: 9999,
            monthlyPriceUsd: 120,
            maxAcademies: 10,
            maxCourses: null,
            maxVideoStorageBytes: null,
            customDomains: true,
            edgeHosting: true,
            hostingTarget: 'vercel',
            features: ['Unlimited video storage'],
          },
        ],
      }),
    );

    const dbRows = new Map<string, Record<string, any>>();
    const planModelMock: any = {
      updateOne: jest.fn(async ({ key }: { key: string }, update: any) => {
        dbRows.set(key, { ...update.$set });
      }),
      updateMany: jest.fn(async () => undefined),
      find: jest.fn(() => ({
        sort: () => ({
          lean: () => ({
            exec: async () =>
              Array.from(dbRows.values()).sort(
                (a, b) => Number(a.rank) - Number(b.rank),
              ),
          }),
        }),
      })),
    };

    const catalogService = new PlanCatalogService(
      planModelMock,
      new ConfigService({ PLATFORM_PLANS_CONFIG_PATH: configPath }),
      cacheService,
    );

    await catalogService.syncFromConfig();
    const starter = await catalogService.getPlanEntitlements('starter');
    expect(starter.label).toBe('Starter Custom');
    expect(starter.maxVideoStorageBytes).toBe(30 * 1024 ** 3);
    expect(starter.maxCourses).toBe(12);

    const enterprise = await catalogService.getPlanEntitlements(
      'enterprise-unlimited',
    );
    expect(enterprise.maxVideoStorageBytes).toBeNull();

    const collisionPath = path.join(tmpDir, 'plans.collision.json');
    fs.writeFileSync(
      collisionPath,
      JSON.stringify({
        version: 1,
        plans: [
          {
            plan: 'demo',
            label: 'Demo',
            tagline: 'Demo tier',
            monthlyPriceInr: 0,
            monthlyPriceUsd: 0,
            maxAcademies: 1,
            maxCourses: 1,
            maxVideoStorageBytes: 1024 ** 3,
          },
          {
            plan: 'free',
            label: 'Free',
            tagline: 'Free tier',
            monthlyPriceInr: 0,
            monthlyPriceUsd: 0,
            maxAcademies: 1,
            maxCourses: 1,
            maxVideoStorageBytes: 1024 ** 3,
          },
        ],
      }),
    );

    const collidingService = new PlanCatalogService(
      planModelMock,
      new ConfigService({ PLATFORM_PLANS_CONFIG_PATH: collisionPath }),
      cacheService,
    );
    expect(() => collidingService.loadConfiguredPlans()).toThrow(
      /Duplicate plan key "free"/,
    );
  });
});
