import { z } from 'zod';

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
  ENTERPRISE = 'enterprise',
}

export type CanonicalTenantPlan =
  | TenantPlan.DEMO
  | TenantPlan.STARTER
  | TenantPlan.PRO
  | TenantPlan.PLATINUM;

export type TenantEdgeHostingTarget = 'vps' | 'vercel';

export interface PlanEntitlements {
  plan: string;
  label: string;
  tagline: string;
  rank?: number;
  badgeText?: string;
  isDefault?: boolean;
  isPublic?: boolean;
  isActive?: boolean;
  monthlyPriceInr: number;
  monthlyPriceUsd: number;
  maxAcademies: number;
  maxCourses: number | null;
  maxVideos: number | null;
  maxVideoBytes: number;
  customDomains: boolean;
  edgeHosting: boolean;
  customAuthProviders?: boolean;
  hostingTarget: TenantEdgeHostingTarget;
  features: string[];
}

export const PLAN_ENTITLEMENTS: Record<CanonicalTenantPlan, PlanEntitlements> = {
  [TenantPlan.DEMO]: {
    plan: TenantPlan.DEMO,
    label: 'Demo Sandbox',
    tagline: 'Explore OpenLMS live with a 1-course showcase academy.',
    rank: 0,
    isDefault: true,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 0,
    monthlyPriceUsd: 0,
    maxAcademies: 1,
    maxCourses: 1,
    maxVideos: 5,
    maxVideoBytes: 100 * 1024 * 1024,
    customDomains: false,
    edgeHosting: false,
    customAuthProviders: false,
    hostingTarget: 'vps',
    features: [
      'Up to 1 demo academy workspace',
      'Up to 1 course in Studio',
      'Up to 5 HLS-transcoded videos (max 100 MB each)',
      'Theme Customizer & Storefront Preview',
      'Shared OpenLMS / Demo subdomain',
    ],
  },
  [TenantPlan.STARTER]: {
    plan: TenantPlan.STARTER,
    label: 'Starter',
    tagline: 'Launch a live monetized academy on dedicated VPS infrastructure.',
    rank: 1,
    isDefault: false,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 999,
    monthlyPriceUsd: 12,
    maxAcademies: 1,
    maxCourses: 10,
    maxVideos: 50,
    maxVideoBytes: 2 * 1024 * 1024 * 1024,
    customDomains: true,
    edgeHosting: false,
    customAuthProviders: true,
    hostingTarget: 'vps',
    features: [
      'Up to 1 academy workspace',
      'Up to 10 published courses',
      'Up to 50 HLS videos (max 2 GB each)',
      'White-label custom domain (Cloudflare for SaaS)',
      'Cashfree / Razorpay / Stripe course checkout',
    ],
  },
  [TenantPlan.PRO]: {
    plan: TenantPlan.PRO,
    label: 'Pro',
    tagline: 'Global Vercel Edge frontend routing for growing academies.',
    rank: 2,
    badgeText: 'Popular',
    isDefault: false,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 2999,
    monthlyPriceUsd: 39,
    maxAcademies: 2,
    maxCourses: 50,
    maxVideos: 250,
    maxVideoBytes: 5 * 1024 * 1024 * 1024,
    customDomains: true,
    edgeHosting: true,
    customAuthProviders: true,
    hostingTarget: 'vercel',
    features: [
      'Up to 2 academy workspaces',
      'Up to 50 published courses',
      'Up to 250 HLS videos (max 5 GB each)',
      'Vercel Edge subdomain + custom domain CDN',
      'BYOK AI Study Tutor & Curriculum Copilot',
    ],
  },
  [TenantPlan.PLATINUM]: {
    plan: TenantPlan.PLATINUM,
    label: 'Platinum',
    tagline: 'Unlimited courses, videos, and dedicated Vercel Edge delivery.',
    rank: 3,
    isDefault: false,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 6999,
    monthlyPriceUsd: 89,
    maxAcademies: 3,
    maxCourses: null,
    maxVideos: null,
    maxVideoBytes: 5 * 1024 * 1024 * 1024,
    customDomains: true,
    edgeHosting: true,
    customAuthProviders: true,
    hostingTarget: 'vercel',
    features: [
      'Up to 3 academy workspaces',
      'Unlimited courses & HLS video library (up to 5 GB per file)',
      'Priority Vercel Edge frontend delivery (<slug>.classroot.in + custom domain)',
      'Full AI Study Tutor, Certificates, SCORM & Webhooks',
      'Dedicated tenant domain automation',
    ],
  },
};

export function normalizePlanKey(plan?: string | null): string {
  const cleaned = String(plan || '')
    .trim()
    .toLowerCase();
  if (!cleaned || cleaned === TenantPlan.FREE) {
    return TenantPlan.DEMO;
  }
  if (cleaned === TenantPlan.ENTERPRISE) {
    return TenantPlan.PLATINUM;
  }
  return cleaned;
}

export function normalizeTenantPlan(
  plan?: string | TenantPlan | null,
): CanonicalTenantPlan {
  switch (String(plan || '').toLowerCase()) {
    case TenantPlan.STARTER:
      return TenantPlan.STARTER;
    case TenantPlan.PRO:
      return TenantPlan.PRO;
    case TenantPlan.PLATINUM:
    case TenantPlan.ENTERPRISE:
      return TenantPlan.PLATINUM;
    case TenantPlan.FREE:
    case TenantPlan.DEMO:
    default:
      return TenantPlan.DEMO;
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
  monthlyPriceUsd: z.number().min(0),
  maxAcademies: z.number().int().min(1),
  maxCourses: z.number().int().min(1).nullable(),
  maxVideos: z.number().int().min(1).nullable(),
  maxVideoBytes: z.number().int().min(1024 * 1024),
  customDomains: z.boolean().default(false),
  edgeHosting: z.boolean().default(false),
  customAuthProviders: z.boolean().optional().default(true),
  hostingTarget: z.enum(['vps', 'vercel']).default('vps'),
  features: z.array(z.string().trim().min(1)).default([]),
});

export const PlatformPlansConfigSchema = z.object({
  version: z.number().int().min(1).optional(),
  plans: z.array(PlatformPlanDefinitionSchema).min(1),
});

export type PlatformPlansConfig = z.infer<typeof PlatformPlansConfigSchema>;

export const PlatformBillingCheckoutSchema = z.object({
  plan: PlanKeySchema,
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
