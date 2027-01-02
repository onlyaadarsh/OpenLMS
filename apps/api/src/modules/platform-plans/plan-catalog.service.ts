import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Model } from 'mongoose';
import {
  PLANS,
  PLAN_ENTITLEMENTS,
  PlanEntitlements,
  PlatformPlansConfigSchema,
  TenantPlan,
  getPlanEntitlements as getStaticPlanEntitlements,
  normalizePlanKey,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import {
  PlatformPlanDocument,
  PlatformPlanRecord,
} from './schemas/platform-plan.schema';

const PLAN_CATALOG_CACHE_KEY = 'platform:plans:catalog';
const PLAN_CATALOG_CACHE_TTL_SECONDS = 300;

@Injectable()
export class PlanCatalogService implements OnModuleInit {
  private readonly logger = new Logger(PlanCatalogService.name);

  constructor(
    @InjectModel(PlatformPlanRecord.name)
    private readonly planModel: Model<PlatformPlanDocument>,
    private readonly configService: ConfigService,
    @Optional() private readonly cacheService?: CacheService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.syncFromConfig();
    } catch (error) {
      this.logger.warn(
        `Failed to sync plan catalog on startup, using fallback defaults: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private resolveConfigFilePath(): string | null {
    const configured = (
      this.configService.get<string>('PLATFORM_PLANS_CONFIG_PATH') ||
      process.env.PLATFORM_PLANS_CONFIG_PATH ||
      ''
    ).trim();

    if (configured) {
      const resolved = path.isAbsolute(configured)
        ? configured
        : path.resolve(process.cwd(), configured);
      if (!fs.existsSync(resolved)) {
        throw new Error(`Configured plan catalog file not found: ${resolved}`);
      }
      return resolved;
    }

    const candidates = [
      path.resolve(process.cwd(), 'plans.config.json'),
      path.resolve(process.cwd(), 'apps/api/plans.config.json'),
      path.resolve(__dirname, '../../../plans.config.json'),
      path.resolve(__dirname, '../../../../plans.config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  private getBuiltInDefaultPlans(): PlanEntitlements[] {
    return Object.values(PLANS);
  }

  loadConfiguredPlans(): {
    source: 'config_file' | 'default';
    configPath: string | null;
    plans: PlanEntitlements[];
  } {
    const filePath = this.resolveConfigFilePath();
    if (!filePath) {
      return {
        source: 'default',
        configPath: null,
        plans: this.getBuiltInDefaultPlans(),
      };
    }

    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = PlatformPlansConfigSchema.parse(parsedJson);
    const seen = new Set<string>();
    const canonicalIds = new Set([
      'free',
      'demo',
      'starter',
      'pro',
      'scale',
      'platinum',
      'enterprise',
    ]);
    const customPlans: PlanEntitlements[] = validated.plans
      .filter((item) => !canonicalIds.has(normalizePlanKey(item.plan)))
      .map((item, idx) => {
      const normalizedKey = normalizePlanKey(item.plan);
      if (seen.has(normalizedKey)) {
        throw new Error(`Duplicate plan key "${normalizedKey}" in ${filePath}`);
      }
      seen.add(normalizedKey);
      return {
        plan: normalizedKey,
        label: item.label,
        tagline: item.tagline,
        rank: item.rank ?? idx,
        ...(item.badgeText ? { badgeText: item.badgeText } : {}),
        isDefault: Boolean(item.isDefault),
        isPublic: item.isPublic ?? true,
        isActive: item.isActive ?? true,
        monthlyPriceInr: item.monthlyPriceInr,
        annualPriceInr:
          item.annualPriceInr ?? Math.round(item.monthlyPriceInr * 10),
        monthlyPriceUsd: item.monthlyPriceUsd,
        maxAcademies: item.maxAcademies,
        maxCourses: item.maxCoursesPerAcademy ?? item.maxCourses,
        maxCoursesPerAcademy: item.maxCoursesPerAcademy ?? item.maxCourses,
        maxActiveStudentsPerMonth: item.maxActiveStudentsPerMonth ?? 25,
        maxVideos: item.maxHostedVideosPerAcademy ?? item.maxVideos,
        maxHostedVideosPerAcademy:
          item.maxHostedVideosPerAcademy ?? item.maxVideos,
        maxVideoBytes: item.maxVideoFileSizeBytes ?? item.maxVideoBytes,
        maxVideoFileSizeBytes:
          item.maxVideoFileSizeBytes ?? item.maxVideoBytes,
        commissionPercent: 0,
        customDomains: item.customDomains,
        edgeHosting: item.edgeHosting,
        customAuthProviders: item.customAuthProviders ?? true,
        paymentGateways:
          item.paymentGateways ??
          (normalizedKey !== 'free' && normalizedKey !== 'demo'),
        whiteLabelSmtp:
          item.whiteLabelSmtp ??
          (normalizedKey !== 'free' && normalizedKey !== 'demo'),
        hostingTarget: item.hostingTarget,
        features: item.features,
        featureFlags:
          item.featureFlags ??
          PLANS.free.featureFlags,
      };
    });
    const plans = [...this.getBuiltInDefaultPlans(), ...customPlans];

    return { source: 'config_file', configPath: filePath, plans };
  }

  private toPlanEntitlements(doc: Record<string, any>): PlanEntitlements {
    return {
      plan: String(doc.key),
      label: String(doc.label),
      tagline: String(doc.tagline),
      rank: Number(doc.rank ?? 0),
      ...(doc.badge_text ? { badgeText: String(doc.badge_text) } : {}),
      isDefault: Boolean(doc.is_default),
      isPublic: doc.is_public !== false,
      isActive: doc.is_active !== false,
      monthlyPriceInr: Number(doc.monthly_price_inr ?? 0),
      annualPriceInr: Number(
        doc.annual_price_inr ?? Number(doc.monthly_price_inr ?? 0) * 10,
      ),
      monthlyPriceUsd: Number(doc.monthly_price_usd ?? 0),
      maxAcademies: Number(doc.max_academies ?? 1),
      maxCourses:
        doc.max_courses === null || doc.max_courses === undefined
          ? null
          : Number(doc.max_courses),
      maxCoursesPerAcademy:
        doc.max_courses === null || doc.max_courses === undefined
          ? null
          : Number(doc.max_courses),
      maxActiveStudentsPerMonth: Number(doc.max_active_students_per_month ?? 25),
      maxVideos:
        doc.max_videos === null || doc.max_videos === undefined
          ? null
          : Number(doc.max_videos),
      maxHostedVideosPerAcademy:
        doc.max_videos === null || doc.max_videos === undefined
          ? null
          : Number(doc.max_videos),
      maxVideoBytes: Number(doc.max_video_bytes ?? 100 * 1024 * 1024),
      maxVideoFileSizeBytes: Number(
        doc.max_video_bytes ?? 100 * 1024 * 1024,
      ),
      commissionPercent: 0,
      customDomains: Boolean(doc.custom_domains),
      edgeHosting: Boolean(doc.edge_hosting),
      customAuthProviders: doc.custom_auth_providers !== false,
      paymentGateways:
        typeof doc.payment_gateways === 'boolean'
          ? doc.payment_gateways
          : doc.key !== 'free' && doc.key !== 'demo',
      whiteLabelSmtp:
        typeof doc.white_label_smtp === 'boolean'
          ? doc.white_label_smtp
          : doc.key !== 'free' && doc.key !== 'demo',
      hostingTarget: doc.hosting_target === 'vercel' ? 'vercel' : 'vps',
      features: Array.isArray(doc.features) ? doc.features.map(String) : [],
      featureFlags: doc.feature_flags || PLANS.free.featureFlags,
    };
  }

  async syncFromConfig(): Promise<{
    source: 'config_file' | 'default';
    configPath: string | null;
    syncedCount: number;
  }> {
    const { source, configPath, plans } = this.loadConfiguredPlans();
    const now = new Date();
    const activeKeys: string[] = [];

    for (let idx = 0; idx < plans.length; idx += 1) {
      const plan = plans[idx];
      activeKeys.push(plan.plan);
      await this.planModel.updateOne(
        { key: plan.plan },
        {
          $set: {
            key: plan.plan,
            label: plan.label,
            tagline: plan.tagline,
            rank: plan.rank ?? idx,
            badge_text: plan.badgeText || null,
            is_default: Boolean(plan.isDefault),
            is_public: plan.isPublic !== false,
            is_active: plan.isActive !== false,
            monthly_price_inr: plan.monthlyPriceInr,
            annual_price_inr: plan.annualPriceInr,
            monthly_price_usd: plan.monthlyPriceUsd,
            max_academies: plan.maxAcademies,
            max_active_students_per_month: plan.maxActiveStudentsPerMonth,
            max_courses: plan.maxCourses,
            max_videos: plan.maxVideos,
            max_video_bytes: plan.maxVideoBytes,
            custom_domains: plan.customDomains,
            edge_hosting: plan.edgeHosting,
            custom_auth_providers: plan.customAuthProviders !== false,
            payment_gateways: plan.paymentGateways !== false,
            white_label_smtp: plan.whiteLabelSmtp !== false,
            hosting_target: plan.hostingTarget,
            features: plan.features,
            feature_flags: plan.featureFlags,
            source,
            synced_at: now,
          },
        },
        { upsert: true },
      );
    }

    await this.planModel.updateMany(
      { key: { $nin: activeKeys } },
      {
        $set: {
          is_active: false,
          is_public: false,
          synced_at: now,
        },
      },
    );

    if (this.cacheService) {
      await this.cacheService.del(PLAN_CATALOG_CACHE_KEY).catch(() => undefined);
    }

    this.logger.log(
      `Synced ${plans.length} platform plans to MongoDB from ${source}${
        configPath ? ` (${configPath})` : ''
      }`,
    );

    return {
      source,
      configPath,
      syncedCount: plans.length,
    };
  }

  async listCatalog(): Promise<PlanEntitlements[]> {
    const loader = async (): Promise<PlanEntitlements[]> => {
      const docs = await this.planModel
        .find({ is_active: true })
        .sort({ rank: 1, key: 1 })
        .lean()
        .exec();

      if (!docs || docs.length === 0) {
        return this.loadConfiguredPlans().plans;
      }

      return docs.map((d) => this.toPlanEntitlements(d));
    };

    if (this.cacheService) {
      return this.cacheService.getOrSet<PlanEntitlements[]>(
        PLAN_CATALOG_CACHE_KEY,
        PLAN_CATALOG_CACHE_TTL_SECONDS,
        loader,
      );
    }

    return loader();
  }

  async listPublicPlans(): Promise<PlanEntitlements[]> {
    const catalog = await this.listCatalog();
    return catalog.filter((p) => p.isPublic !== false && p.isActive !== false);
  }

  async findActivePlan(planKey?: string | null): Promise<PlanEntitlements | null> {
    const normalized = normalizePlanKey(planKey);
    const catalog = await this.listCatalog();
    return catalog.find((p) => p.plan === normalized) || null;
  }

  async getDefaultPlan(): Promise<PlanEntitlements> {
    const catalog = await this.listCatalog();
    return (
      catalog.find((p) => p.isDefault) ||
      catalog.find((p) => p.plan === TenantPlan.FREE) ||
      catalog[0] ||
      getStaticPlanEntitlements(TenantPlan.DEMO)
    );
  }

  async getDefaultPlanKey(): Promise<string> {
    const def = await this.getDefaultPlan();
    return def.plan;
  }

  async getPlanEntitlements(
    planKey?: string | null,
  ): Promise<PlanEntitlements> {
    const normalized = normalizePlanKey(planKey);
    const catalog = await this.listCatalog();
    const matched = catalog.find((p) => p.plan === normalized);
    if (matched) {
      return matched;
    }
    return this.getDefaultPlan();
  }

  async isVercelEdgePlan(planKey?: string | null): Promise<boolean> {
    const entitlements = await this.getPlanEntitlements(planKey);
    return Boolean(entitlements.edgeHosting);
  }
}
