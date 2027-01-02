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
  maxHostedVideosPerAcademy: number | null;
  maxVideos: number | null;
  maxVideoFileSizeBytes: number;
  maxVideoBytes: number;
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

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

function definePlan(
  plan: CanonicalTenantPlanId,
  values: Omit<
    PlanEntitlements,
    | 'plan'
    | 'maxCourses'
    | 'maxVideos'
    | 'maxVideoBytes'
    | 'maxVideoFileSizeBytes'
    | 'commissionPercent'
    | 'hostingTarget'
    | 'edgeHosting'
    | 'customAuthProviders'
    | 'paymentGateways'
    | 'whiteLabelSmtp'
  > & {
    maxCoursesPerAcademy: number | null;
    maxHostedVideosPerAcademy: number;
    maxVideoFileSizeBytes: number;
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
    maxVideos: values.maxHostedVideosPerAcademy,
    maxVideoBytes: values.maxVideoFileSizeBytes,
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
    maxHostedVideosPerAcademy: 5,
    maxVideoFileSizeBytes: 100 * MiB,
    customDomains: false,
    features: [
      '1 academy',
      '1 course',
      '25 active students each month',
      '5 hosted videos, up to 100 MB each',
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
    maxHostedVideosPerAcademy: 50,
    maxVideoFileSizeBytes: 500 * MiB,
    customDomains: true,
    features: [
      '1 academy',
      '10 courses',
      '250 active students each month',
      '50 hosted videos, up to 500 MB each',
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
    maxHostedVideosPerAcademy: 200,
    maxVideoFileSizeBytes: GiB,
    customDomains: true,
    features: [
      '2 academies',
      '50 courses per academy',
      '1,000 active students per academy each month',
      '200 hosted videos per academy, up to 1 GB each',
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
    maxHostedVideosPerAcademy: 500,
    maxVideoFileSizeBytes: 2 * GiB,
    customDomains: true,
    features: [
      '3 academies',
      'Unlimited courses per academy',
      '3,000 active students per academy each month',
      '500 hosted videos per academy, up to 2 GB each',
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
