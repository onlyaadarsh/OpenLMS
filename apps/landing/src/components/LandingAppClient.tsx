'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Check,
  Cpu,
  CreditCard,
  Film,
  Globe,
  Layers,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { TenantPlan, type PlanEntitlements } from '@openlms/types';
import { AuthCheckoutModal } from '@/components/AuthCheckoutModal';
import {
  formatPlanLabel,
  useSaasBilling,
} from '@/lib/use-saas-billing';
import { BillingCycleToggle } from './BillingCycleToggle';

const FEATURES = [
  {
    icon: Film,
    title: 'Adaptive Bitrate HLS Streaming',
    description:
      'Upload MP4, MOV, or MKV once; background workers produce encrypted-URL 360p–1080p fMP4 streams with VTT scrubbing thumbnails.',
  },
  {
    icon: Globe,
    title: 'White-Label Custom Domains',
    description:
      'Run on <academy>.classroot.in or connect learn.yourbrand.com with automated DNS verification and SSL provisioning.',
  },
  {
    icon: Cpu,
    title: 'Edge Delivery for Pro & Platinum',
    description:
      'Pro and Platinum academies automatically route storefronts to global Edge CDN while keeping unified APIs & video storage.',
  },
  {
    icon: Sparkles,
    title: 'Cited RAG AI Study Tutor',
    description:
      'Grounded AI study assistant answers learner questions directly from your course lessons with clickable citations and BYOK AI keys.',
  },
  {
    icon: CreditCard,
    title: 'Multi-Gateway Monetization',
    description:
      'Accept Cashfree, Razorpay, Stripe, PayPal, or invoice checkouts with encrypted tenant gateway keys and idempotent webhooks.',
  },
  {
    icon: Award,
    title: 'Verified PDF Certificates',
    description:
      'Issue tamper-evident PDF certificates with unique QR verification links when learners complete required modules and quizzes.',
  },
];

export function LandingAppClient({
  initialPlans,
}: {
  initialPlans?: PlanEntitlements[];
}) {
  const billing = useSaasBilling(initialPlans);
  const [billingCycle, setBillingCycle] = React.useState<
    'monthly' | 'annual'
  >('monthly');

  return (
    <div className="min-h-screen bg-gradient-to-b from-white via-slate-50 to-white">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-extrabold text-white">
              CR
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                ClassRoot
              </span>
              <span className="ml-2 hidden rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-block">
                Powered by OpenLMS
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <Link href="/pricing" className="hover:text-slate-900">
              Pricing
            </Link>
            <a
              href={`${billing.openlmsDemoUrl}/login?mode=register`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-900"
            >
              Explore Demo
            </a>
          </nav>

          <div className="flex items-center gap-3">
            {billing.authChecked && billing.actor ? (
              <>
                <span className="hidden items-center gap-2 text-xs text-slate-600 sm:inline-flex">
                  <span className="max-w-[140px] truncate font-medium text-slate-800">
                    {billing.actor.firstName || billing.actor.email}
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                    {formatPlanLabel(billing.entitledPlan, billing.plans)}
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
                <Link
                  href="/pricing"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Launch Academy <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-20 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
            <Layers className="h-3.5 w-3.5" />
            Open-Source Transparency · Managed Cloud Infrastructure
          </div>
          <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl">
            Teach anything on{' '}
            <span className="text-indigo-600">your own domain</span>, backed by
            edge speed.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
            ClassRoot gives educators, bootcamps, and coaching businesses an
            isolated academy with adaptive HLS streaming, AI study tutors, custom
            domains, and automated checkout—ready in minutes.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              Get Started on ClassRoot <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href={`${billing.openlmsDemoUrl}/login?mode=register`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Explore OpenLMS Demo Sandbox
            </a>
          </div>
        </section>

        <section
          id="features"
          className="mx-auto max-w-6xl border-y border-slate-200/80 px-6 py-20"
        >
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">
              Everything required to run a modern academy
            </h2>
            <p className="mt-3 text-sm text-slate-600">
              Built on the open-source OpenLMS core, operated on high-availability
              cloud and edge infrastructure.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-6xl px-6 py-20">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              Simple, Scale-Ready Pricing
            </span>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Explore Free in Demo Mode, or Launch Live
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Choose the academy size and student allowance that fit your
              teaching plans.
            </p>
            <div className="mt-4">
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
              >
                Compare all plans &amp; upgrade benefits <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-900">0% commission</p>
              <p className="mt-1 text-sm text-slate-600">
                Connect your own payment provider and keep your course earnings.
              </p>
            </div>
            <BillingCycleToggle
              value={billingCycle}
              onChange={setBillingCycle}
            />
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {billing.plans.map((plan) => {
              const isPopular = Boolean(
                plan.badgeText || plan.plan === TenantPlan.PRO,
              );
              const isDemo = Boolean(
                plan.isDefault ||
                  plan.plan === TenantPlan.DEMO ||
                  (plan.monthlyPriceInr === 0 && plan.monthlyPriceUsd === 0),
              );
              const isCurrent = Boolean(
                billing.actor && billing.entitledPlan === plan.plan,
              );
              return (
                <div
                  key={plan.plan}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-6 shadow-sm transition ${
                    isPopular
                      ? 'border-indigo-600 ring-2 ring-indigo-600/20'
                      : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-slate-900">
                        {isDemo ? 'Free' : plan.label}
                      </h3>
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
                      {plan.monthlyPriceUsd > 0 ? (
                        <span className="ml-2 text-xs text-slate-500">
                          (₹{(billingCycle === 'annual'
                            ? plan.annualPriceInr
                            : plan.monthlyPriceInr
                          ).toLocaleString('en-IN')}
                          {billingCycle === 'annual' ? '/year' : '/month'})
                        </span>
                      ) : null}
                    </div>

                    <ul className="mt-6 space-y-2.5 text-xs text-slate-700">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-8">
                    {isDemo ? (
                      <a
                        href={`${billing.openlmsDemoUrl}/login?mode=register`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                      >
                        Try Demo Sandbox <ArrowRight className="h-4 w-4" />
                      </a>
                    ) : isCurrent ? (
                      <a
                        href={`${billing.appConsoleUrl}/workspace`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-600 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Current Plan ({plan.label}) <ArrowRight className="h-4 w-4" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => billing.handlePlanSelect(plan)}
                        className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                          isPopular
                            ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        Choose {plan.label} <ArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <p>ClassRoot · Managed White-Label Academies</p>
          <div className="flex items-center gap-4">
            <Link href="/pricing" className="hover:text-slate-800">
              Pricing &amp; Plans
            </Link>
            <a
              href={`${billing.openlmsDemoUrl}/login?mode=register`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-800"
            >
              OpenLMS Open-Source Showcase
            </a>
            <a
              href={`${billing.appConsoleUrl}/workspace`}
              className="hover:text-slate-800"
            >
              Workspace Console
            </a>
          </div>
        </div>
      </footer>

      <AuthCheckoutModal
        modalOpen={billing.modalOpen}
        setModalOpen={billing.setModalOpen}
        actor={billing.actor}
        pendingPlan={billing.pendingPlan}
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
