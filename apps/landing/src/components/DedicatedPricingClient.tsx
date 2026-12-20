'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LogOut,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BillingCycleToggle } from '@/components/BillingCycleToggle';
import {
  TenantPlan,
  normalizePlanKey,
  type PlanEntitlements,
} from '@openlms/types';
import { AuthCheckoutModal } from '@/components/AuthCheckoutModal';
import {
  formatMaxMbOrGb,
  formatPlanLabel,
  getPlanRank,
  getUpgradeHighlights,
  resolvePlanFromCatalog,
  useSaasBilling,
} from '@/lib/use-saas-billing';

export function DedicatedPricingClient({
  initialPlans,
}: {
  initialPlans?: PlanEntitlements[];
}) {
  const billing = useSaasBilling(initialPlans);
  const [billingCycle, setBillingCycle] = React.useState<'monthly' | 'annual'>(
    'monthly',
  );
  const activeCanonicalPlan = normalizePlanKey(billing.entitledPlan);
  const currentEntitlements =
    billing.accountEntitlements ||
    resolvePlanFromCatalog(activeCanonicalPlan, billing.plans);
  const currentRank = getPlanRank(activeCanonicalPlan, billing.plans);

  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-slate-50 to-white">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-slate-900 hover:opacity-90"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-extrabold text-white">
                CR
              </div>
              <span className="text-base font-bold tracking-tight">
                ClassRoot
              </span>
            </Link>
            <Link
              href="/"
              className="hidden items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
            >
              <ArrowLeft className="h-3 w-3" /> Back to Home
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {billing.authChecked && billing.actor ? (
              <>
                <span className="hidden items-center gap-2 text-xs text-slate-600 sm:inline-flex">
                  <span className="max-w-[160px] truncate font-medium text-slate-800">
                    {billing.actor.email}
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    {formatPlanLabel(billing.entitledPlan, billing.plans)} Plan
                  </span>
                </span>
                <a
                  href={`${billing.appConsoleUrl}/workspace`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Open App <ArrowRight className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={billing.handleSignOut}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => billing.handleOpenAuthOnly('login')}
                  className="text-sm font-semibold text-slate-700 hover:text-slate-900"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => billing.handleOpenAuthOnly('register')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Create Account
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-6 py-12">
        <div className="max-w-2xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Account Plan &amp; Upgrades
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Manage Your ClassRoot Account Plan
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Plans apply to your entire ClassRoot account—upgrading unlocks higher
            limits, additional academies, and custom domains across every academy
            you own.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <p className="font-semibold text-slate-900">0% commission</p>
            <p className="mt-1 text-sm text-slate-600">
              Connect your own Razorpay, Cashfree, or Stripe account and keep
              your course earnings.
            </p>
          </div>
        </section>

        {/* Active Account Plan & Benefits Summary */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {billing.authChecked && billing.actor ? (
            <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Your Active Account Plan
                </p>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    {formatPlanLabel(billing.entitledPlan, billing.plans)}
                  </h2>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    Active
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Account: <span className="font-medium">{billing.actor.email}</span>
                </p>
                <p className="text-sm text-slate-600">
                  {currentEntitlements.tagline}
                </p>
              </div>

              <div className="lg:col-span-2">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  What Your Current Plan Includes
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-500">Academy Workspaces: </span>
                    <span className="font-semibold text-slate-900">
                      Up to {currentEntitlements.maxAcademies}{' '}
                      {currentEntitlements.maxAcademies === 1
                        ? 'academy'
                        : 'academies'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-500">Courses per Academy: </span>
                    <span className="font-semibold text-slate-900">
                      {currentEntitlements.maxCourses ?? 'Unlimited'}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-500">Hosted Videos &amp; Size: </span>
                    <span className="font-semibold text-slate-900">
                      {currentEntitlements.maxVideos ?? 'Unlimited'} videos ·{' '}
                      {formatMaxMbOrGb(currentEntitlements.maxVideoBytes)} max
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-500">Domains &amp; Delivery: </span>
                    <span className="font-semibold text-slate-900">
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
                <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-indigo-600" />
                  Sign in to inspect your active plan and upgrade benefits
                </p>
                <p className="text-xs text-slate-600">
                  Once signed in, each higher tier highlights exactly what new
                  limits and features you unlock on your account.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => billing.handleOpenAuthOnly('login')}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => billing.handleOpenAuthOnly('register')}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Create Account
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Open source
            </p>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              Self-Hosted — ₹0
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Download ClassRoot and run it on your own servers. The software
              is free; you manage your own hosting.
            </p>
          </div>
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-6">
            <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
              Add-on
            </p>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              Need more students?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              Add +1,000 active students for ₹999/month.
            </p>
          </div>
        </section>

        {/* Plan Comparison & Upgrade Cards */}
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-bold text-slate-900">Choose your plan</h2>
            <p className="mt-1 text-xs text-slate-500">
              Switch billing anytime. Annual plans cost 10 months’ price.
            </p>
          </div>
          <BillingCycleToggle
            value={billingCycle}
            onChange={setBillingCycle}
          />
        </div>

        <section className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {billing.plans.map((plan) => {
            const planRank = getPlanRank(plan.plan, billing.plans);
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
              <div
                key={plan.plan}
                className={`flex flex-col justify-between rounded-2xl border p-6 shadow-sm transition-shadow ${
                  isCurrent
                    ? 'border-emerald-600 bg-emerald-50/30 ring-1 ring-emerald-600'
                    : isPopular
                      ? 'border-indigo-600 bg-white ring-1 ring-indigo-600'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {isDemo ? 'Free' : plan.label}
                    </h3>
                    {isCurrent ? (
                      <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        Current Plan
                      </span>
                    ) : isPopular ? (
                      <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                        {plan.badgeText || 'Popular'}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-2 min-h-[40px] text-xs text-slate-600">
                    {plan.tagline}
                  </p>

                  <div className="mt-5 flex items-baseline gap-1">
                    <span
                      key={`${plan.plan}-${billingCycle}`}
                      className="billing-price-enter text-3xl font-extrabold text-slate-900"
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
                    <span className="text-xs text-slate-500">
                      {plan.monthlyPriceInr === 0
                        ? 'forever'
                        : billingCycle === 'annual'
                          ? '/year'
                          : '/month'}
                    </span>
                  </div>
                  {plan.monthlyPriceInr > 0 ? (
                    <p className="mt-1 text-xs font-medium text-slate-500">
                      + 18% GST
                    </p>
                  ) : null}

                  <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-700">
                    Max {plan.maxAcademies}{' '}
                    {plan.maxAcademies === 1 ? 'Academy' : 'Academies'} ·{' '}
                    {plan.maxCourses ?? 'Unlimited'} Courses ·{' '}
                    {formatMaxMbOrGb(plan.maxVideoBytes)}/video
                  </div>

                  {upgradeHighlights.length > 0 ? (
                    <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-800">
                        What You Unlock on Upgrade
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-indigo-950">
                        {upgradeHighlights.map((item) => (
                          <li key={item} className="flex items-start gap-1.5">
                            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-indigo-600" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-xs text-slate-700">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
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
                      className="w-full cursor-not-allowed rounded-xl bg-emerald-600/15 px-4 py-2.5 text-sm font-semibold text-emerald-800"
                    >
                      Current Plan Active
                    </button>
                  ) : isDowngrade ? (
                    <button
                      type="button"
                      disabled
                      className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-500"
                    >
                      Included in Your Plan
                    </button>
                  ) : isDemo ? (
                    <a
                      href={`${billing.appConsoleUrl}/login?mode=register`}
                      className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Start for free
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        billing.handlePlanSelect(plan, billingCycle)
                      }
                      className={`w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                        isPopular
                          ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {billing.actor
                        ? `Upgrade to ${plan.label}`
                        : `Get Started with ${plan.label}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-6">
        <nav
          aria-label="Policy links"
          className="mx-auto flex max-w-6xl flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500"
        >
          <Link href="/" className="hover:text-slate-800">
            Home
          </Link>
          <Link href="/contact" className="hover:text-slate-800">
            Contact Us
          </Link>
          <Link href="/terms" className="hover:text-slate-800">
            Terms &amp; Conditions
          </Link>
          <Link href="/refunds" className="hover:text-slate-800">
            Refunds &amp; Cancellations
          </Link>
        </nav>
      </footer>

      <AuthCheckoutModal
        modalOpen={billing.modalOpen}
        setModalOpen={billing.setModalOpen}
        actor={billing.actor}
        pendingPlan={billing.pendingPlan}
        billingCycle={billing.pendingBillingCycle}
        authMode={billing.authMode}
        setAuthMode={billing.setAuthMode}
        firstName={billing.firstName}
        setFirstName={billing.setFirstName}
        lastName={billing.lastName}
        setLastName={billing.setLastName}
        email={billing.email}
        setEmail={billing.setEmail}
        password={billing.password}
        setPassword={billing.setPassword}
        busy={billing.busy}
        error={billing.error}
        setError={billing.setError}
        appConsoleUrl={billing.appConsoleUrl}
        onAuthSubmit={billing.handleAuthSubmit}
        onStartCheckout={billing.startCheckoutForActor}
      />
    </div>
  );
}
