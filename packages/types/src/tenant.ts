import { z } from 'zod';
import { PLANS } from './plans';
import type {
  CanonicalTenantPlanId,
  PlanEntitlements,
} from './plans';

export {
  PLANS,
  ADDITIONAL_STUDENT_PACK,
  formatStorageBytes,
  isTopPlanTier,
} from './plans';
export type { CanonicalTenantPlanId, PlanEntitlements, PlanFeatureFlags } from './plans';

export enum TenantAccountType {
  INDIVIDUAL = 'individual',
  ORGANIZATION = 'organization',
}

export enum TenantPlan {
  FREE = 'free',
  DEMO = 'demo',
  STARTER = 'starter',
  PRO = 'pro',
  PLATINUM = 'platinum',
  SCALE = 'scale',
  ENTERPRISE = 'enterprise',
}

export type CanonicalTenantPlan = CanonicalTenantPlanId;

export type TenantEdgeHostingTarget = 'vps' | 'vercel';

export const PLAN_ENTITLEMENTS: Record<string, PlanEntitlements> = {
  ...PLANS,
  [TenantPlan.DEMO]: PLANS.free,
  [TenantPlan.PLATINUM]: PLANS.scale,
  [TenantPlan.ENTERPRISE]: PLANS.scale,
};

export function normalizePlanKey(plan?: string | null): string {
  const cleaned = String(plan || '')
    .trim()
    .toLowerCase();
  if (!cleaned || cleaned === TenantPlan.FREE || cleaned === TenantPlan.DEMO) {
    return TenantPlan.FREE;
  }
  if (
    cleaned === TenantPlan.ENTERPRISE ||
    cleaned === TenantPlan.PLATINUM
  ) {
    return TenantPlan.SCALE;
  }
  return cleaned;
}

export function normalizeTenantPlan(
  plan?: string | TenantPlan | null,
): CanonicalTenantPlan {
  switch (normalizePlanKey(plan)) {
    case TenantPlan.FREE:
      return TenantPlan.FREE;
    case TenantPlan.STARTER:
      return TenantPlan.STARTER;
    case TenantPlan.PRO:
      return TenantPlan.PRO;
    case TenantPlan.SCALE:
      return TenantPlan.SCALE;
    default:
      return TenantPlan.FREE;
  }
}

export function getPlanEntitlements(
  plan?: string | TenantPlan | null,
): PlanEntitlements {
  return PLAN_ENTITLEMENTS[normalizeTenantPlan(plan)];
}

export function isVercelEdgePlan(plan?: string | TenantPlan | null): boolean {
  return getPlanEntitlements(plan).edgeHosting;
}

export enum TenantStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  TRIAL = 'trial',
}

export type TenantSuspensionReason = 'plan_limit' | 'admin';

export enum DomainType {
  SUBDOMAIN = 'subdomain',
  CUSTOM = 'custom',
}

export enum SslStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  FAILED = 'failed',
}

export const TenantSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Slug must contain lowercase letters, numbers, or hyphens');

export const TenantSettingsSchema = z.object({
  allowSelfSignup: z.boolean().default(true),
  enableAi: z.boolean().default(false),
  defaultCurrency: z.string().trim().toUpperCase().length(3).default('USD'),
  defaultLocale: z.string().trim().min(2).max(10).default('en'),
  supportedLocales: z.array(z.string().trim().min(2).max(10)).default(['en']),
});

export const CreateTenantSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: TenantSlugSchema,
  accountType: z.enum(TenantAccountType).default(TenantAccountType.INDIVIDUAL),
  settings: TenantSettingsSchema.partial().optional(),
});

export const UpdateTenantSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  accountType: z.enum(TenantAccountType).optional(),
  settings: TenantSettingsSchema.partial().optional(),
});

export const AddCustomDomainSchema = z.object({
  host: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/, 'Invalid domain host'),
  isPrimary: z.boolean().default(false),
});

export const PlanKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Invalid plan key');

export const PlatformPlanDefinitionSchema = z.object({
  plan: PlanKeySchema,
  label: z.string().trim().min(1).max(80),
  tagline: z.string().trim().min(1).max(240),
  rank: z.number().int().min(0).default(0),
  badgeText: z.string().trim().max(40).optional(),
  isDefault: z.boolean().optional().default(false),
  isPublic: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  monthlyPriceInr: z.number().min(0),
  annualPriceInr: z.number().min(0).optional(),
  monthlyPriceUsd: z.number().min(0),
  maxAcademies: z.number().int().min(1),
  maxCoursesPerAcademy: z.number().int().min(1).nullable().optional(),
  maxCourses: z.number().int().min(1).nullable(),
  maxActiveStudentsPerMonth: z.number().int().min(1).optional(),
  maxVideoStorageBytes: z.number().int().min(1024 * 1024).nullable().optional(),
  maxHostedVideosPerAcademy: z.number().int().min(1).nullable().optional(),
  maxVideos: z.number().int().min(1).nullable().optional(),
  maxVideoFileSizeBytes: z.number().int().min(1024 * 1024).nullable().optional(),
  maxVideoBytes: z.number().int().min(1024 * 1024).nullable().optional(),
  commissionPercent: z.literal(0).optional(),
  customDomains: z.boolean().default(false),
  edgeHosting: z.boolean().default(false),
  customAuthProviders: z.boolean().optional().default(true),
  paymentGateways: z.boolean().optional().default(true),
  whiteLabelSmtp: z.boolean().optional().default(true),
  hostingTarget: z.enum(['vps', 'vercel']).default('vps'),
  features: z.array(z.string().trim().min(1)).default([]),
  featureFlags: z.object({
    customDomain: z.boolean(),
    brandingRemoval: z.boolean(),
    certificates: z.boolean(),
    aiStudyTutor: z.boolean(),
    webhooks: z.boolean(),
    headlessApi: z.boolean(),
    prioritySupport: z.boolean(),
    unlimitedExternalVideoEmbeds: z.literal(true),
  }).optional(),
});

export const PlatformPlansConfigSchema = z.object({
  version: z.number().int().min(1).optional(),
  plans: z.array(PlatformPlanDefinitionSchema).min(1),
});

export type PlatformPlansConfig = z.infer<typeof PlatformPlansConfigSchema>;

export const PlatformBillingCheckoutSchema = z.object({
  plan: PlanKeySchema,
  billingCycle: z.enum(['monthly', 'annual']).optional(),
  extraStudentPacks: z.number().int().min(0).max(100).optional(),
  tenantId: z.string().trim().optional(),
  academyName: z.string().trim().min(2).max(100).optional(),
  academySlug: TenantSlugSchema.optional(),
  customerEmail: z.string().trim().email(),
  customerName: z.string().trim().min(1).max(120).optional(),
  customerPhone: z.string().trim().min(6).max(20).optional(),
  provider: z.enum(['cashfree', 'razorpay', 'stripe', 'manual']).optional(),
  returnUrl: z.string().trim().url().optional(),
});

export type TenantSettings = z.infer<typeof TenantSettingsSchema>;
export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;
export type UpdateTenantInput = z.infer<typeof UpdateTenantSchema>;
export type AddCustomDomainInput = z.infer<typeof AddCustomDomainSchema>;
export type PlatformBillingCheckoutInput = z.infer<typeof PlatformBillingCheckoutSchema>;

export type BillingCycle = 'monthly' | 'annual';

export interface TenantSubscriptionSummary {
  planId: string;
  billingCycle: BillingCycle;
  status: 'active' | 'past_due' | 'cancelled' | 'expired';
  extraStudentPacks: number;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  gracePeriodEndsAt?: string;
}

export interface WorkspaceAcademyQuota {
  tenantId: string;
  name: string;
  slug: string;
  coursesUsed: number;
  coursesMax: number | null;
  videosUsed: number;
  videoStorageUsedBytes: number;
  videoStorageMaxBytes: number | null;
  videoStorageRemainingBytes: number | null;
  /** @deprecated Use `videoStorageMaxBytes` instead. */
  videosMax?: number | null;
  /** @deprecated Use `videoStorageMaxBytes` instead. */
  maxVideoSizeBytes?: number | null;
  /** @deprecated Use `formatStorageBytes(videoStorageMaxBytes)` instead. */
  maxVideoSizeLabel?: string;
  activeStudentsUsed: number;
  activeStudentsMax: number;
  quotaWarningLevel: 0 | 80 | 100;
  gracePeriodEndsAt?: string;
}

export interface WorkspaceQuotasSummary {
  subscription: TenantSubscriptionSummary;
  plan: PlanEntitlements;
  academies: WorkspaceAcademyQuota[];
}

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  accountType: TenantAccountType;
  plan: string;
  status: TenantStatus;
  suspendedReason?: TenantSuspensionReason;
  activeThemeId?: string;
  settings: TenantSettings;
  createdAt?: string;
  updatedAt?: string;
}

export interface TenantDomainSummary {
  id: string;
  tenantId: string;
  host: string;
  type: DomainType;
  isPrimary: boolean;
  dnsVerified: boolean;
  verificationToken?: string;
  sslStatus: SslStatus;
}

export interface TenantUsageSummary {
  tenantId: string;
  slug: string;
  name: string;
  saasPlansEnabled: boolean;
  customDomainsEnabled: boolean;
  vercelEdgeRoutingEnabled: boolean;
  plan: string;
  entitlements: PlanEntitlements;
  usage: {
    coursesCount: number;
    videosCount: number;
    videoStorageBytes: number;
  };
  routing: {
    hostingTarget: TenantEdgeHostingTarget;
    primaryHost: string;
    primaryUrl: string;
  };
}

export interface WorkspaceSummary {
  tenantId: string;
  name: string;
  slug: string;
  status: TenantStatus;
  suspendedReason?: TenantSuspensionReason;
  plan: string;
  entitlements: PlanEntitlements;
  roles: string[];
  primaryHost: string;
  studioUrl: string;
  storefrontUrl: string;
  hostingTarget: TenantEdgeHostingTarget;
  usage: {
    coursesCount: number;
    videosCount: number;
    videoStorageBytes: number;
  };
}

export interface ResolvedTenantContext {
  tenantId: string;
  slug: string;
  name: string;
  host: string;
  plan?: string;
  status: TenantStatus;
  suspendedReason?: TenantSuspensionReason;
  settings: TenantSettings;
}
