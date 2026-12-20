'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  PLAN_ENTITLEMENTS,
  TenantPlan,
  normalizePlanKey,
  normalizeTenantPlan,
  type CanonicalTenantPlan,
  type PlanEntitlements,
} from '@openlms/types';

export const SAAS_PLANS: PlanEntitlements[] = [
  PLAN_ENTITLEMENTS[TenantPlan.FREE],
  PLAN_ENTITLEMENTS[TenantPlan.STARTER],
  PLAN_ENTITLEMENTS[TenantPlan.PRO],
  PLAN_ENTITLEMENTS[TenantPlan.SCALE],
];

const FALLBACK_PLAN_RANK: Record<CanonicalTenantPlan, number> = {
  [TenantPlan.FREE]: 0,
  [TenantPlan.STARTER]: 1,
  [TenantPlan.PRO]: 2,
  [TenantPlan.SCALE]: 3,
};

export interface LandingActor {
  userId: string;
  email: string;
  firstName?: string;
  lastName?: string;
}

interface CashfreeCheckoutResult {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: Record<string, unknown>;
}

declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => {
      checkout: (options: {
        paymentSessionId: string;
        returnUrl?: string;
        redirectTarget?: '_modal' | '_self';
      }) => Promise<CashfreeCheckoutResult>;
    };
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

export function resolvePlanFromCatalog(
  planRaw?: string | null,
  catalog: PlanEntitlements[] = SAAS_PLANS,
): PlanEntitlements {
  const key = normalizePlanKey(planRaw);
  const direct = catalog.find((item) => item.plan === key);
  if (direct) return direct;
  const fallback = catalog.find(
    (item) => item.isDefault || item.plan === TenantPlan.FREE,
  );
  return fallback || catalog[0] || PLAN_ENTITLEMENTS[normalizeTenantPlan(planRaw)];
}

export function formatPlanLabel(
  plan?: string | null,
  catalog: PlanEntitlements[] = SAAS_PLANS,
): string {
  const key = normalizePlanKey(plan);
  if (key === TenantPlan.FREE) {
    return 'Free';
  }
  const matched = catalog.find((item) => item.plan === key);
  if (matched?.label) {
    return matched.label;
  }
  switch (key) {
    case TenantPlan.STARTER:
      return 'Starter';
    case TenantPlan.PRO:
      return 'Pro';
    case TenantPlan.SCALE:
      return 'Scale';
    default:
      return key
        .split('-')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ') || 'Free';
  }
}

export function getPlanRank(
  plan?: string | null,
  catalog: PlanEntitlements[] = SAAS_PLANS,
): number {
  const key = normalizePlanKey(plan);
  const idx = catalog.findIndex((item) => item.plan === key);
  if (idx >= 0) {
    const entry = catalog[idx];
    return typeof entry.rank === 'number' ? entry.rank : idx;
  }
  return FALLBACK_PLAN_RANK[normalizeTenantPlan(plan)];
}

export function formatMaxMbOrGb(bytes: number): string {
  const mb = Math.round(bytes / (1024 * 1024));
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(mb % 1024 === 0 ? 0 : 1)} GB`;
  }
  return `${mb} MB`;
}

export function getUpgradeHighlights(
  currentPlanRaw: string | null | undefined,
  target: PlanEntitlements,
  catalog: PlanEntitlements[] = SAAS_PLANS,
): string[] {
  const current = resolvePlanFromCatalog(currentPlanRaw, catalog);
  if (getPlanRank(target.plan, catalog) <= getPlanRank(current.plan, catalog)) {
    return [];
  }

  const deltas: string[] = [];
  if (target.maxAcademies > current.maxAcademies) {
    deltas.push(
      `Up to ${target.maxAcademies} academies (up from ${current.maxAcademies})`,
    );
  }
  if (target.maxCourses === null && current.maxCourses !== null) {
    deltas.push(`Unlimited courses per academy (up from ${current.maxCourses})`);
  } else if (
    target.maxCourses !== null &&
    current.maxCourses !== null &&
    target.maxCourses > current.maxCourses
  ) {
    deltas.push(
      `Up to ${target.maxCourses} courses per academy (up from ${current.maxCourses})`,
    );
  }

  if (target.maxVideos === null && current.maxVideos !== null) {
    deltas.push(`Unlimited hosted videos (up from ${current.maxVideos})`);
  } else if (
    target.maxVideos !== null &&
    current.maxVideos !== null &&
    target.maxVideos > current.maxVideos
  ) {
    deltas.push(
      `Up to ${target.maxVideos} hosted videos (up from ${current.maxVideos})`,
    );
  }

  if (target.maxVideoBytes > current.maxVideoBytes) {
    deltas.push(
      `Up to ${formatMaxMbOrGb(target.maxVideoBytes)} per video (up from ${formatMaxMbOrGb(current.maxVideoBytes)})`,
    );
  }

  if (target.customDomains && !current.customDomains) {
    deltas.push('Custom domain with automatic SSL');
  }

  return deltas;
}

async function loadExternalScript(
  src: string,
  isLoaded: () => boolean,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isLoaded()) return true;

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${src}"]`,
  );
  if (existing) {
    return new Promise((resolve) => {
      if (isLoaded()) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(isLoaded()), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
    });
  }

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve(isLoaded());
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function useSaasBilling(initialPlans?: PlanEntitlements[]) {
  const isDevEnv = process.env.NODE_ENV !== 'production';
  const [apiUrl, setApiUrl] = useState(() =>
    (
      process.env.NEXT_PUBLIC_API_URL ||
      (isDevEnv ? 'http://localhost:4000' : 'https://api.classroot.in')
    ).replace(/\/$/, ''),
  );
  const [appConsoleUrl, setAppConsoleUrl] = useState(() =>
    (
      process.env.NEXT_PUBLIC_APP_CONSOLE_URL ||
      (isDevEnv ? 'http://localhost:3000' : 'https://app.classroot.in')
    ).replace(/\/$/, ''),
  );
  const [openlmsDemoUrl, setOpenlmsDemoUrl] = useState(() =>
    (
      process.env.NEXT_PUBLIC_OPENLMS_DEMO_URL ||
      (isDevEnv ? 'http://localhost:3000' : 'https://openlms.billionlogic.com')
    ).replace(/\/$/, ''),
  );

  const [plans, setPlans] = useState<PlanEntitlements[]>(
    initialPlans?.length ? initialPlans : SAAS_PLANS,
  );
  const [actor, setActor] = useState<LandingActor | null>(null);
  const [entitledPlan, setEntitledPlan] = useState<string>(TenantPlan.DEMO);
  const [accountEntitlements, setAccountEntitlements] =
    useState<PlanEntitlements | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [upgradeTenantId, setUpgradeTenantId] = useState<string | undefined>();

  const [modalOpen, setModalOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<PlanEntitlements | null>(null);
  const [pendingBillingCycle, setPendingBillingCycle] = useState<
    'monthly' | 'annual'
  >('monthly');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPlans = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/api/v1/platform-billing/plans`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.plans) && data.plans.length > 0) {
        setPlans(data.plans as PlanEntitlements[]);
      }
    } catch {
      // Keep fallback plans when API is offline
    }
  }, [apiUrl]);

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/api/v1/auth/me`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        setActor(null);
        setEntitledPlan(TenantPlan.DEMO);
        setAccountEntitlements(null);
        return null;
      }
      const data = await res.json().catch(() => null);
      if (data?.actor?.userId) {
        setActor(data.actor);
        setEntitledPlan(data.entitledPlan || TenantPlan.DEMO);
        setAccountEntitlements(data.entitlements || null);
        return data.actor as LandingActor;
      }
      setActor(null);
      setEntitledPlan(TenantPlan.DEMO);
      setAccountEntitlements(null);
      return null;
    } catch {
      setActor(null);
      setAccountEntitlements(null);
      return null;
    } finally {
      setAuthChecked(true);
    }
  }, [apiUrl]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isLocalHost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      if (isLocalHost) {
        if (!process.env.NEXT_PUBLIC_API_URL) {
          setApiUrl('http://localhost:4000');
        }
        if (!process.env.NEXT_PUBLIC_APP_CONSOLE_URL) {
          setAppConsoleUrl('http://localhost:3000');
        }
        if (!process.env.NEXT_PUBLIC_OPENLMS_DEMO_URL) {
          setOpenlmsDemoUrl('http://localhost:3000');
        }
      }
      const params = new URLSearchParams(window.location.search);
      const tid = params.get('tenantId')?.trim();
      if (tid) setUpgradeTenantId(tid);
    }
    void loadSession();
  }, [loadSession]);

  const verifyOrderAndRedirect = async (
    orderId: string,
    payload: Record<string, unknown>,
    fallbackNextRoute: string,
    plan: PlanEntitlements,
  ) => {
    const verifyRes = await fetch(
      `${apiUrl}/api/v1/platform-billing/orders/${encodeURIComponent(orderId)}/verify`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    const verifyData = await verifyRes.json().catch(() => null);
    if (!verifyRes.ok || verifyData?.status !== 'completed') {
      setPendingPlan(plan);
      setModalOpen(true);
      setError(
        verifyData?.failureReason ||
          verifyData?.message ||
          'Payment could not be verified yet. Please complete payment or retry.',
      );
      return;
    }

    const nextRoute = verifyData?.nextRoute || fallbackNextRoute;
    window.location.href = `${appConsoleUrl}${nextRoute}`;
  };

  const startCheckoutForActor = async (
    plan: PlanEntitlements,
    currentActor: LandingActor,
    billingCycle: 'monthly' | 'annual' = 'monthly',
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/platform-billing/checkout`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: plan.plan,
          billingCycle,
          ...(upgradeTenantId ? { tenantId: upgradeTenantId } : {}),
          customerName:
            `${currentActor.firstName || ''} ${currentActor.lastName || ''}`.trim() ||
            undefined,
          customerEmail: currentActor.email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to initiate subscription checkout.');
        return;
      }

      const fallbackNextRoute = upgradeTenantId ? '/workspace' : '/onboarding';
      const action = data.action;

      if (action?.type === 'redirect_url' && action.checkoutUrl) {
        window.location.href = action.checkoutUrl;
        return;
      }

      if (action?.type === 'cashfree_modal') {
        const loaded = await loadExternalScript(
          'https://sdk.cashfree.com/js/v3/cashfree.js',
          () => Boolean(window.Cashfree),
        );
        if (!loaded || !window.Cashfree) {
          setError('Unable to load Cashfree Checkout SDK.');
          return;
        }
        setModalOpen(false);
        const cashfree = window.Cashfree({
          mode: action.environment === 'production' ? 'production' : 'sandbox',
        });
        const cfResult = await cashfree.checkout({
          paymentSessionId: action.paymentSessionId,
          returnUrl: action.returnUrl,
          redirectTarget: '_modal',
        });
        if (cfResult?.error) {
          setPendingPlan(plan);
          setModalOpen(true);
          setError(
            cfResult.error.message ||
              'Cashfree checkout was cancelled or failed.',
          );
          return;
        }
        if (cfResult?.redirect) {
          return;
        }
        await verifyOrderAndRedirect(
          data.orderId,
          {
            cf_order_id: action.orderId,
            payment_session_id: action.paymentSessionId,
            ...(cfResult?.paymentDetails || {}),
          },
          fallbackNextRoute,
          plan,
        );
        return;
      }

      if (action?.type === 'razorpay_modal') {
        const loaded = await loadExternalScript(
          'https://checkout.razorpay.com/v1/checkout.js',
          () => Boolean(window.Razorpay),
        );
        if (!loaded || !window.Razorpay) {
          setError('Unable to load Razorpay Checkout modal.');
          return;
        }
        setModalOpen(false);
        const rzp = new window.Razorpay({
          key: action.keyId,
          amount: action.amountMinor,
          currency: action.currency,
          order_id: action.orderId,
          name: 'ClassRoot',
          handler: async (rzpRes: Record<string, string>) => {
            await verifyOrderAndRedirect(
              data.orderId,
              rzpRes,
              fallbackNextRoute,
              plan,
            );
          },
        });
        rzp.open();
        return;
      }

      if (action?.type === 'manual_instructions') {
        await verifyOrderAndRedirect(
          data.orderId,
          {},
          fallbackNextRoute,
          plan,
        );
        return;
      }

      window.location.href = `${appConsoleUrl}${fallbackNextRoute}`;
    } catch {
      setError('Network error reaching ClassRoot billing API.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlanSelect = (
    plan: PlanEntitlements,
    billingCycle: 'monthly' | 'annual' = 'monthly',
  ) => {
    setError(null);
    setPendingPlan(plan);
    setPendingBillingCycle(billingCycle);
    setModalOpen(true);
  };

  const handleOpenAuthOnly = (mode: 'login' | 'register') => {
    setError(null);
    setPendingPlan(null);
    setAuthMode(mode);
    setModalOpen(true);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint =
        authMode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register';
      const body =
        authMode === 'login'
          ? { email, password }
          : { firstName, lastName, email, password };

      const res = await fetch(`${apiUrl}${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Authentication failed.');
        return;
      }

      const freshActor = await loadSession();
      if (!freshActor) {
        setError('Signed in, but unable to verify session.');
        return;
      }

      if (
        pendingPlan &&
        !pendingPlan.isDefault &&
        pendingPlan.plan !== TenantPlan.FREE
      ) {
        await startCheckoutForActor(
          pendingPlan,
          freshActor,
          pendingBillingCycle,
        );
      } else {
        setModalOpen(false);
      }
    } catch {
      setError('Unable to reach backend API.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await fetch(`${apiUrl}/api/v1/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined);
    setActor(null);
    setEntitledPlan(TenantPlan.DEMO);
  };

  return {
    apiUrl,
    appConsoleUrl,
    openlmsDemoUrl,
    plans,
    actor,
    entitledPlan,
    accountEntitlements,
    authChecked,
    modalOpen,
    setModalOpen,
    pendingPlan,
    pendingBillingCycle,
    authMode,
    setAuthMode,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    email,
    setEmail,
    password,
    setPassword,
    busy,
    error,
    setError,
    handlePlanSelect,
    handleOpenAuthOnly,
    handleAuthSubmit,
    startCheckoutForActor,
    handleSignOut,
  };
}
