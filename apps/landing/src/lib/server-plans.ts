import {
  PLAN_ENTITLEMENTS,
  TenantPlan,
  type PlanEntitlements,
} from '@openlms/types';

export const DEFAULT_SAAS_PLANS: PlanEntitlements[] = [
  PLAN_ENTITLEMENTS[TenantPlan.DEMO],
  PLAN_ENTITLEMENTS[TenantPlan.STARTER],
  PLAN_ENTITLEMENTS[TenantPlan.PRO],
  PLAN_ENTITLEMENTS[TenantPlan.PLATINUM],
];

export async function fetchPublicPlatformPlans(): Promise<PlanEntitlements[]> {
  const isDevEnv = process.env.NODE_ENV !== 'production';
  const apiUrl = (
    process.env.API_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    (isDevEnv ? 'http://localhost:4000' : 'https://api.classroot.in')
  ).replace(/\/$/, '');

  try {
    const res = await fetch(`${apiUrl}/api/v1/platform-billing/plans`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      return DEFAULT_SAAS_PLANS;
    }
    const payload = (await res.json().catch(() => null)) as {
      plans?: PlanEntitlements[];
    } | null;
    if (Array.isArray(payload?.plans) && payload.plans.length > 0) {
      return payload.plans;
    }
  } catch {
    // Fall back gracefully when backend is unreachable
  }

  return DEFAULT_SAAS_PLANS;
}
