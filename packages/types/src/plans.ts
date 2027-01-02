export type CanonicalTenantPlanId = 'free' | 'starter' | 'pro' | 'scale';

export interface PlanFeatureFlags {
  customDomain: boolean;
  brandingRemoval: boolean;
  certificates: boolean;
  aiStudyTutor: boolean;
  webhooks: boolean;
  headlessApi: boolean;
  prioritySupport: boolean;
  unlimitedExternalVideoEmbeds: true;
}

export interface PlanEntitlements {
  plan: string;
  label: string;
  tagline: string;
  rank: number;
  badgeText?: string;
  isDefault: boolean;
  isPublic: boolean;
  isActive: boolean;
  monthlyPriceInr: number;
  annualPriceInr: number;
  monthlyPriceUsd: number;
  maxAcademies: number;
  maxCoursesPerAcademy: number | null;
  maxCourses: number | null;
  maxActiveStudentsPerMonth: number;
  /** Total hosted video storage cap per academy in bytes (`null` = unlimited). */
  maxVideoStorageBytes: number | null;
  /** @deprecated Replaced by `maxVideoStorageBytes`. */
  maxHostedVideosPerAcademy: number | null;
  /** @deprecated Replaced by `maxVideoStorageBytes`. */
  maxVideos: number | null;
  /** @deprecated Replaced by `maxVideoStorageBytes`. */
  maxVideoFileSizeBytes: number | null;
  /** @deprecated Replaced by `maxVideoStorageBytes`. */
  maxVideoBytes: number | null;
  commissionPercent: 0;
  customDomains: boolean;
  edgeHosting: boolean;
  customAuthProviders: boolean;
  paymentGateways?: boolean;
  whiteLabelSmtp?: boolean;
  hostingTarget: 'vps' | 'vercel';
  features: string[];
  featureFlags: PlanFeatureFlags;
}

const KiB = 1024;
const MiB = 1024 * KiB;
const GiB = 1024 * MiB;
const TiB = 1024 * GiB;

export function formatStorageBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) {
    return 'Unlimited';
  }
  const value = Math.max(0, Number(bytes));
  if (!Number.isFinite(value)) {
    return '0 B';
  }
  if (value < KiB) {
    return `${Math.round(value)} B`;
  }
  if (value < MiB) {
    return `${(value / KiB).toFixed(1).replace(/\.0$/, '')} KB`;
  }
  if (value < GiB) {
    return `${(value / MiB).toFixed(1).replace(/\.0$/, '')} MB`;
  }
  if (value < TiB) {
    return `${(value / GiB).toFixed(1).replace(/\.0$/, '')} GB`;
  }
  return `${(value / TiB).toFixed(1).replace(/\.0$/, '')} TB`;
}

export function isTopPlanTier(
  planKey?: string | null,
  entitlements?: Pick<
    PlanEntitlements,
    'plan' | 'rank' | 'maxCourses' | 'maxVideoStorageBytes' | 'edgeHosting'
  > | null,
  catalog?: Array<Pick<PlanEntitlements, 'plan' | 'rank'>>,
): boolean {
  const key = String(planKey || entitlements?.plan || '')
    .trim()
    .toLowerCase();
  if (catalog && catalog.length > 0 && entitlements) {
    const maxRank = Math.max(...catalog.map((p) => Number(p.rank ?? 0)));
    return Number(entitlements.rank ?? 0) >= maxRank;
  }
  return (
    key === 'scale' ||
    key === 'platinum' ||
    key === 'enterprise' ||
    Boolean(
      entitlements &&
        entitlements.maxCourses === null &&
        entitlements.maxVideoStorageBytes === null &&
        entitlements.edgeHosting,
    )
  );
}

function definePlan(
  plan: CanonicalTenantPlanId,
  values: Omit<
    PlanEntitlements,
    | 'plan'
    | 'maxCourses'
    | 'maxVideos'
    | 'maxVideoBytes'
    | 'maxVideoFileSizeBytes'
    | 'maxHostedVideosPerAcademy'
    | 'commissionPercent'
    | 'hostingTarget'
    | 'edgeHosting'
    | 'customAuthProviders'
    | 'paymentGateways'
    | 'whiteLabelSmtp'
  > & {
    maxCoursesPerAcademy: number | null;
    maxVideoStorageBytes: number | null;
    maxHostedVideosPerAcademy?: number | null;
    maxVideoFileSizeBytes?: number | null;
    edgeHosting?: boolean;
    paymentGateways?: boolean;
    whiteLabelSmtp?: boolean;
    hostingTarget?: 'vps' | 'vercel';
  },
): PlanEntitlements {
  const edgeHosting =
    values.edgeHosting ?? (plan === 'pro' || plan === 'scale');
  return {
    ...values,
    plan,
    maxCourses: values.maxCoursesPerAcademy,
    maxVideoStorageBytes: values.maxVideoStorageBytes,
    maxHostedVideosPerAcademy: values.maxHostedVideosPerAcademy ?? null,
    maxVideos: values.maxHostedVideosPerAcademy ?? null,
    maxVideoFileSizeBytes: values.maxVideoFileSizeBytes ?? null,
    maxVideoBytes: values.maxVideoFileSizeBytes ?? null,
    commissionPercent: 0,
    edgeHosting,
    hostingTarget: values.hostingTarget ?? (edgeHosting ? 'vercel' : 'vps'),
    customAuthProviders: values.customDomains,
    paymentGateways: values.paymentGateways ?? plan !== 'free',
    whiteLabelSmtp: values.whiteLabelSmtp ?? plan !== 'free',
  };
}

export const PLANS: Record<CanonicalTenantPlanId, PlanEntitlements> = {
  free: definePlan('free', {
    label: 'Free',
    tagline: 'Start teaching online with a simple academy.',
    rank: 0,
    isDefault: true,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 0,
    annualPriceInr: 0,
    monthlyPriceUsd: 0,
    maxAcademies: 1,
    maxCoursesPerAcademy: 1,
    maxActiveStudentsPerMonth: 25,
    maxVideoStorageBytes: GiB,
    customDomains: false,
    features: [
      '1 academy',
      '1 course',
      '25 active students each month',
      '1 GB video storage',
      'Free academy address',
      'Unlimited external and unlisted YouTube videos',
      '0% platform commission',
    ],
    featureFlags: {
      customDomain: false,
      brandingRemoval: false,
      certificates: false,
      aiStudyTutor: false,
      webhooks: false,
      headlessApi: false,
      prioritySupport: false,
      unlimitedExternalVideoEmbeds: true,
    },
  }),
  starter: definePlan('starter', {
    label: 'Starter',
    tagline: 'Grow your first online academy.',
    rank: 1,
    isDefault: false,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 999,
    annualPriceInr: 9999,
    monthlyPriceUsd: 0,
    maxAcademies: 1,
    maxCoursesPerAcademy: 10,
    maxActiveStudentsPerMonth: 250,
    maxVideoStorageBytes: 20 * GiB,
    customDomains: true,
    features: [
      '1 academy',
      '10 courses',
      '250 active students each month',
      '20 GB video storage',
      'Custom domain with automatic SSL',
      'Unlimited external and unlisted YouTube videos',
      '0% platform commission',
    ],
    featureFlags: {
      customDomain: true,
      brandingRemoval: false,
      certificates: false,
      aiStudyTutor: false,
      webhooks: false,
      headlessApi: false,
      prioritySupport: false,
      unlimitedExternalVideoEmbeds: true,
    },
  }),
  pro: definePlan('pro', {
    label: 'Pro',
    tagline: 'Give a growing academy more room to teach.',
    rank: 2,
    badgeText: 'Popular',
    isDefault: false,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 2499,
    annualPriceInr: 24999,
    monthlyPriceUsd: 0,
    maxAcademies: 2,
    maxCoursesPerAcademy: 50,
    maxActiveStudentsPerMonth: 1000,
    maxVideoStorageBytes: 50 * GiB,
    customDomains: true,
    features: [
      '2 academies',
      '50 courses per academy',
      '1,000 active students per academy each month',
      '50 GB video storage per academy',
      'Custom domain with automatic SSL',
      'Certificates and AI Study Tutor with your own AI key',
      'Unlimited external and unlisted YouTube videos',
      'No “Powered by ClassRoot” badge',
      '0% platform commission',
    ],
    featureFlags: {
      customDomain: true,
      brandingRemoval: true,
      certificates: true,
      aiStudyTutor: true,
      webhooks: false,
      headlessApi: false,
      prioritySupport: false,
      unlimitedExternalVideoEmbeds: true,
    },
  }),
  scale: definePlan('scale', {
    label: 'Scale',
    tagline: 'Support multiple academies and larger learning communities.',
    rank: 3,
    isDefault: false,
    isPublic: true,
    isActive: true,
    monthlyPriceInr: 5999,
    annualPriceInr: 59999,
    monthlyPriceUsd: 0,
    maxAcademies: 3,
    maxCoursesPerAcademy: null,
    maxActiveStudentsPerMonth: 3000,
    maxVideoStorageBytes: TiB,
    customDomains: true,
    features: [
      '3 academies',
      'Unlimited courses per academy',
      '3,000 active students per academy each month',
      '1 TB video storage per academy',
      'Custom domain with automatic SSL',
      'Certificates and AI Study Tutor with your own AI key',
      'Webhooks, API access, and priority support',
      'Unlimited external and unlisted YouTube videos',
      'No “Powered by ClassRoot” badge',
      '0% platform commission',
    ],
    featureFlags: {
      customDomain: true,
      brandingRemoval: true,
      certificates: true,
      aiStudyTutor: true,
      webhooks: true,
      headlessApi: true,
      prioritySupport: true,
      unlimitedExternalVideoEmbeds: true,
    },
  }),
};

export const ADDITIONAL_STUDENT_PACK = {
  studentCount: 1000,
  monthlyPriceInr: 999,
} as const;
