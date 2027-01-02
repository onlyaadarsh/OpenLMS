'use client';

import React from 'react';
import { Check, ShieldCheck, Sparkles } from 'lucide-react';
import { BillingCycleToggle } from '@/components/BillingCycleToggle';
import { useBillingContext } from '@/components/BillingProvider';
import { Reveal } from '@/components/Reveal';
import {
  formatStorageBytes,
  TenantPlan,
  normalizePlanKey,
  type PlanEntitlements,
} from '@openlms/types';
import {
  formatPlanLabel,
  getPlanRank,
  getUpgradeHighlights,
  resolvePlanFromCatalog,
} from '@/lib/use-saas-billing';

export function DedicatedPricingClient({
  initialPlans,
}: {
  initialPlans?: PlanEntitlements[];
}) {
  const billing = useBillingContext();
  const [billingCycle, setBillingCycle] = React.useState<'monthly' | 'annual'>(
    'monthly',
  );
  const plans = billing.plans.length
    ? billing.plans
    : initialPlans?.length
      ? initialPlans
      : [];
  const activeCanonicalPlan = normalizePlanKey(billing.entitledPlan);
  const currentEntitlements =
    billing.accountEntitlements ||
    resolvePlanFromCatalog(activeCanonicalPlan, plans);
  const currentRank = getPlanRank(activeCanonicalPlan, plans);

  return (
    <main className="mx-auto max-w-5xl space-y-10 px-5 py-12 sm:px-6">
        <div className="hero-enter max-w-2xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            Account Plan &amp; Upgrades
          </span>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
            Manage Your ClassRoot Account Plan
          </h1>
          <p className="text-sm leading-relaxed text-ink-600">
            Plans apply to your entire ClassRoot account—upgrading unlocks higher
            limits, additional academies, and custom domains across every academy
            you own.
          </p>
        </div>

        <section className="rounded-2xl border border-line bg-surface p-5 shadow-card-soft">
          <div>
            <p className="font-semibold text-ink-950">0% commission</p>
            <p className="mt-1 text-sm text-ink-600">
              Connect your own Razorpay, Cashfree, or Stripe account and keep
              your course earnings.
            </p>
          </div>
        </section>

        {/* Active Account Plan & Benefits Summary */}
        <section className="rounded-2xl border border-line bg-surface p-6 shadow-card-soft">
          {billing.authChecked && billing.actor ? (
            <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">
                  Your Active Account Plan
                </p>
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-2xl font-extrabold text-ink-950">
                    {formatPlanLabel(billing.entitledPlan, billing.plans)}
                  </h2>
                  <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-200">
                    Active
                  </span>
                </div>
                <p className="text-xs text-ink-600">
                  Account: <span className="font-medium">{billing.actor.email}</span>
                </p>
                <p className="text-sm text-ink-600">
                  {currentEntitlements.tagline}
                </p>
              </div>

              <div className="lg:col-span-2">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-500">
                  What Your Current Plan Includes
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs">
                    <span className="text-ink-500">Academy Workspaces: </span>
                    <span className="font-semibold text-ink-950">
                      Up to {currentEntitlements.maxAcademies}{' '}
                      {currentEntitlements.maxAcademies === 1
                        ? 'academy'
                        : 'academies'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs">
                    <span className="text-ink-500">Courses per Academy: </span>
                    <span className="font-semibold text-ink-950">
                      {currentEntitlements.maxCourses ?? 'Unlimited'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs">
                    <span className="text-ink-500">Video Storage: </span>
                    <span className="font-semibold text-ink-950">
                      {currentEntitlements.maxVideoStorageBytes === null
                        ? 'Unlimited'
                        : `${formatStorageBytes(currentEntitlements.maxVideoStorageBytes)} per academy`}
                    </span>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-xs">
                    <span className="text-ink-500">Domains &amp; Delivery: </span>
                    <span className="font-semibold text-ink-950">
                      {currentEntitlements.customDomains
                        ? 'Custom domain with automatic SSL'
                        : 'Free academy address'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="flex items-center gap-2 text-sm font-bold text-ink-950">
                  <ShieldCheck className="h-4 w-4 text-brand-600" />
                  Sign in to inspect your active plan and upgrade benefits
                </p>
                <p className="text-xs text-ink-600">
                  Once signed in, each higher tier highlights exactly what new
                  limits and features you unlock on your account.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => billing.handleOpenAuthOnly('login')}
                  className="rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-ink-800 hover:bg-ink-50"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => billing.handleOpenAuthOnly('register')}
                  className="rounded-xl bg-ink-950 px-4 py-2 text-sm font-semibold text-white hover:bg-ink-800"
                >
                  Create Account
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-card-soft">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-500">
              Free Forever Starter
            </p>
            <h2 className="mt-2 font-display text-xl font-bold text-ink-950">
              Start Free — ₹0
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">
              Launch your first academy and publish your first course at zero
              cost. No credit card required and no commission on your sales.
            </p>
          </div>
          <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-6">
            <p className="text-xs font-bold uppercase tracking-wide text-brand-700">
              Add-on
            </p>
            <h2 className="mt-2 font-display text-xl font-bold text-ink-950">
              Need more students?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-700">
              Add +1,000 active students for ₹999/month.
            </p>
          </div>
        </section>

        {/* Plan Comparison & Upgrade Cards */}
        <div
          id="plans"
          className="mb-5 flex scroll-mt-20 flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card-soft sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <h2 className="font-display font-bold text-ink-950">Choose your plan</h2>
            <p className="mt-1 text-xs text-ink-500">
              Switch billing anytime. Annual plans cost 10 months’ price.
            </p>
          </div>
          <BillingCycleToggle
            value={billingCycle}
            onChange={setBillingCycle}
          />
        </div>

        <section className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((plan, idx) => {
            const planRank = getPlanRank(plan.plan, plans);
            const isDemo = Boolean(
              plan.isDefault ||
                plan.plan === TenantPlan.FREE ||
                (plan.monthlyPriceInr === 0 && plan.monthlyPriceUsd === 0),
            );
            const isPopular = Boolean(
              plan.badgeText || plan.plan === TenantPlan.PRO,
            );
            const isCurrent = Boolean(
              billing.actor && activeCanonicalPlan === plan.plan,
            );
            const isDowngrade = Boolean(billing.actor && planRank < currentRank);
            const isUpgrade = Boolean(billing.actor && planRank > currentRank);
            const upgradeHighlights =
              billing.actor && isUpgrade
                ? getUpgradeHighlights(
                    billing.entitledPlan,
                    plan,
                    billing.plans,
                  )
                : [];

            return (
              <Reveal key={plan.plan} delay={idx * 60}>
              <div
                className={`flex h-full flex-col justify-between rounded-2xl border p-6 transition hover:-translate-y-0.5 ${
                  isCurrent
                    ? 'border-brand-600 bg-brand-50/40 ring-1 ring-brand-600'
                    : isPopular
                      ? 'border-brand-500 bg-surface shadow-brand-glow ring-1 ring-brand-500/40'
                      : 'border-line bg-surface shadow-card-soft'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-ink-950">
                      {isDemo ? 'Free' : plan.label}
                    </h3>
                    {isCurrent ? (
                      <span className="rounded-full bg-brand-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Current Plan
                      </span>
                    ) : isPopular ? (
                      <span className="rounded-full bg-brand-500 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-950">
                        {plan.badgeText || 'Popular'}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-2 min-h-[40px] text-xs text-ink-600">
                    {plan.tagline}
                  </p>

                  <div className="mt-5 flex items-baseline gap-1">
                    <span
                      key={`${plan.plan}-${billingCycle}`}
                      className="billing-price-enter font-display text-3xl font-extrabold text-ink-950"
                    >
                      {(billingCycle === 'annual'
                        ? plan.annualPriceInr
                        : plan.monthlyPriceInr) === 0
                        ? '₹0'
                        : `₹${(billingCycle === 'annual'
                            ? plan.annualPriceInr
                            : plan.monthlyPriceInr
                          ).toLocaleString('en-IN')}`}
                    </span>
                    <span className="text-xs text-ink-500">
                      {plan.monthlyPriceInr === 0
                        ? 'forever'
                        : billingCycle === 'annual'
                          ? '/year'
                          : '/month'}
                    </span>
                  </div>
                  {plan.monthlyPriceInr > 0 ? (
                    <p className="mt-1 text-xs font-medium text-ink-500">
                      + 18% GST
                    </p>
                  ) : null}

                  <div className="mt-4 rounded-xl bg-ink-50 px-3 py-2 text-[11px] font-medium text-ink-700">
                    Max {plan.maxAcademies}{' '}
                    {plan.maxAcademies === 1 ? 'Academy' : 'Academies'} ·{' '}
                    {plan.maxCourses ?? 'Unlimited'} Courses ·{' '}
                    {plan.maxVideoStorageBytes === null
                      ? 'Unlimited storage'
                      : `${formatStorageBytes(plan.maxVideoStorageBytes)} storage`}
                  </div>

                  {upgradeHighlights.length > 0 ? (
                    <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50/70 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-brand-800">
                        What You Unlock on Upgrade
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-brand-900">
                        {upgradeHighlights.map((item) => (
                          <li key={item} className="flex items-start gap-1.5">
                            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-brand-600" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <ul className="mt-5 space-y-2.5 border-t border-line pt-5 text-xs text-ink-700">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6">
                  {isCurrent ? (
                    <button
                      type="button"
                      disabled
                      className="w-full cursor-not-allowed whitespace-nowrap rounded-full bg-brand-600/15 px-4 py-2.5 text-sm font-semibold text-brand-800"
                    >
                      Current Plan
                    </button>
                  ) : isDowngrade ? (
                    <button
                      type="button"
                      disabled
                      className="w-full cursor-not-allowed whitespace-nowrap rounded-full border border-line bg-ink-100 px-4 py-2.5 text-sm font-medium text-ink-500"
                    >
                      Included
                    </button>
                  ) : isDemo ? (
                    <button
                      type="button"
                      onClick={() => billing.handleOpenAuthOnly('register')}
                      className="inline-flex w-full items-center justify-center whitespace-nowrap rounded-full border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink-900 transition hover:bg-ink-50"
                    >
                      Start Free
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        billing.handlePlanSelect(plan, billingCycle)
                      }
                      className={`cta-sheen w-full whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition-colors ${
                        isPopular
                          ? 'bg-brand-500 text-ink-950 hover:bg-brand-400'
                          : 'bg-ink-950 text-white hover:bg-ink-800'
                      }`}
                    >
                      {billing.actor ? 'Upgrade' : `Choose ${plan.label}`}
                    </button>
                  )}
                </div>
              </div>
              </Reveal>
            );
          })}
        </section>
      </main>
  );
}
