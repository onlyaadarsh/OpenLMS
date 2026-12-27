'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Check,
  CreditCard,
  Film,
  Globe,
  Layers,
  Minus,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { TenantPlan, type PlanEntitlements } from '@openlms/types';
import { BillingCycleToggle } from '@/components/BillingCycleToggle';
import { useBillingContext } from '@/components/BillingProvider';
import { CommissionCalculator } from '@/components/CommissionCalculator';
import { FaqSection } from '@/components/FaqSection';
import { FeaturesShowcase } from '@/components/FeaturesShowcase';
import { HeroPreview } from '@/components/HeroPreview';
import { HowItWorksSection } from '@/components/HowItWorksSection';
import { Reveal } from '@/components/Reveal';
import { siteConfig } from '../../site.config';
import { themeConfig } from '../../theme.config';

const CAPABILITIES = [
  {
    icon: Layers,
    title: 'Built for Growing Coaching Teams',
    description:
      'Run multiple courses, batches, or even separate academies from one simple dashboard as your student base expands.',
    span: 'lg:col-span-2',
  },
  {
    icon: ShieldCheck,
    title: 'You Own Your Students',
    description:
      'Your student list, course videos, and revenue belong completely to you — no surprise algorithm changes.',
    span: '',
  },
  {
    icon: Film,
    title: 'Smooth HD Video & YouTube',
    description:
      'Playback adjusts automatically to every student’s internet speed, or embed unlisted YouTube lectures in seconds.',
    span: '',
  },
  {
    icon: CreditCard,
    title: 'UPI, Cards & Global Payments',
    description:
      'Connect Razorpay, Cashfree, Stripe, or PayPal and receive student fees straight into your own bank account.',
    span: '',
  },
  {
    icon: Sparkles,
    title: '24×7 AI Doubt Assistant',
    description:
      'Students ask doubts inside any lesson and get instant answers pulled directly from your course material.',
    span: '',
  },
  {
    icon: Award,
    title: 'Automatic Certificates',
    description:
      'Celebrate every student milestone with branded, shareable completion certificates and verification links.',
    span: '',
  },
  {
    icon: Search,
    title: 'Made to Be Found on Google',
    description:
      'Fast, mobile-friendly course pages designed so new students discover your academy organically online.',
    span: 'lg:col-span-2',
  },
];

function ComparisonCell({ value }: { value: string | boolean }) {
  if (typeof value === 'string') {
    const highlight =
      value === '0%' || value.toLowerCase() === 'minutes';
    return (
      <span
        className={`text-xs font-bold ${
          highlight ? 'text-brand-600' : 'text-ink-600'
        }`}
      >
        {value}
      </span>
    );
  }
  return value ? (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-100 text-brand-700">
      <Check className="h-3 w-3" />
    </span>
  ) : (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-ink-100 text-ink-400">
      <Minus className="h-3 w-3" />
    </span>
  );
}

export function LandingAppClient({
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

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line/70 bg-canvas pb-14 pt-12 sm:pb-20 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="mesh-hero pointer-events-none absolute inset-0" />
        <div className="bg-architectural-grid mask-radial-fade pointer-events-none absolute inset-0" />

        <div className="relative mx-auto max-w-5xl px-5 sm:px-6">
          <div className="mx-auto max-w-3xl text-center">
            <div className="hero-enter">
              <div className="badge-border-beam shadow-brand-pill">
                <span className="relative z-10 inline-flex items-center gap-2 rounded-full bg-surface px-4 py-1.5 text-xs font-semibold text-ink-800">
                  <span className="h-2 w-2 rounded-full bg-brand-500" />
                  For Teachers, Coaching Institutes &amp; Creators
                </span>
              </div>
            </div>

            <h1 className="hero-enter hero-delay-1 mt-6 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-ink-950 sm:text-5xl lg:text-[3.75rem]">
              Build your online academy.{' '}
              <span className="bg-gradient-to-r from-brand-600 via-brand-500 to-accent-500 bg-clip-text text-transparent">
                Keep 100% of what you earn.
              </span>
            </h1>

            <p className="hero-enter hero-delay-2 mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ink-600 sm:text-lg">
              The all-in-one online course platform for teachers, coaching
              institutes, and creators — sell courses online under your own
              brand, accept UPI &amp; card payments straight to your bank, and
              support students 24×7 with an AI doubt assistant.
            </p>

            <div className="hero-enter hero-delay-3 mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/pricing"
                className="cta-sheen inline-flex items-center gap-2 rounded-full bg-ink-950 px-6 py-3.5 text-sm font-semibold text-white shadow-card-hover transition hover:-translate-y-0.5 hover:bg-ink-800"
              >
                Start Your Free Academy <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-6 py-3.5 text-sm font-semibold text-ink-900 shadow-card-soft transition hover:-translate-y-0.5 hover:border-line-strong hover:bg-ink-50"
              >
                See How It Works
              </a>
            </div>

            <div className="hero-enter hero-delay-4 mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-ink-500">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-brand-600" />
                Free ₹0 forever starter plan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-brand-600" />
                No credit card required
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-brand-600" />
                Ready in minutes
              </span>
            </div>
          </div>

          <div className="hero-enter hero-delay-5">
            <HeroPreview />
          </div>
        </div>
      </section>

      {/* Tabbed Features Showcase */}
      <FeaturesShowcase />

      {/* Interactive 0% Commission Calculator */}
      <CommissionCalculator />

      {/* Capabilities Bento Grid */}
      <section className="border-b border-line/70 bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Reveal className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                Built for Modern Teaching
              </span>
              <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
                Powerful tools that feel effortless for every teacher.
              </h2>
            </div>
            <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-xs font-semibold text-ink-600">
              <Users className="h-3.5 w-3.5 text-brand-600" />
              All-in-one academy
            </span>
          </Reveal>

          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Reveal
                  key={item.title}
                  delay={Math.min(idx * 55, 280)}
                  className={item.span}
                >
                  <div className="group h-full rounded-2xl border border-line bg-canvas p-5 shadow-card-soft transition hover:-translate-y-0.5 hover:border-brand-300 hover:bg-surface hover:shadow-card-hover sm:p-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface text-brand-600 ring-1 ring-line transition group-hover:bg-brand-50 group-hover:ring-brand-200">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-base font-bold text-ink-950">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
                      {item.description}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Dark 3-Step Setup Section */}
      <HowItWorksSection />

      {/* Live Pricing & Comparison Table */}
      <section
        id="pricing"
        className="scroll-mt-16 border-b border-line/70 bg-canvas py-16 sm:py-24"
      >
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
              <Globe className="h-3.5 w-3.5" />
              Simple, Transparent Pricing
            </span>
            <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
              Start free today. Upgrade as you grow.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-600 sm:text-base">
              Pick the plan that matches your batches and student count — with
              0% commission on every plan.
            </p>
          </Reveal>

          <Reveal delay={70}>
            <div className="mt-9 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card-soft sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-display text-sm font-bold text-ink-950">
                  Flexible billing — switch anytime
                </p>
                <p className="mt-0.5 text-xs text-ink-600 sm:text-sm">
                  Go annual and get 2 months free on every paid plan.
                </p>
              </div>
              <BillingCycleToggle
                value={billingCycle}
                onChange={setBillingCycle}
              />
            </div>
          </Reveal>

          <div className="mt-7 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan, idx) => {
              const isPopular = Boolean(
                plan.badgeText || plan.plan === TenantPlan.PRO,
              );
              const isDemo = Boolean(
                plan.isDefault ||
                  plan.plan === TenantPlan.FREE ||
                  (plan.monthlyPriceInr === 0 && plan.monthlyPriceUsd === 0),
              );
              const isCurrent = Boolean(
                billing.actor && billing.entitledPlan === plan.plan,
              );
              const displayPrice =
                billingCycle === 'annual'
                  ? plan.annualPriceInr
                  : plan.monthlyPriceInr;

              return (
                <Reveal key={plan.plan} delay={idx * 65}>
                  <div
                    className={`flex h-full flex-col justify-between rounded-2xl border bg-surface p-5 transition duration-200 hover:-translate-y-0.5 ${
                      isPopular
                        ? 'border-brand-500 shadow-brand-glow ring-1 ring-brand-500/40'
                        : 'border-line shadow-card-soft hover:border-line-strong hover:shadow-card-hover'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-ink-950">
                          {isDemo ? 'Free' : plan.label}
                        </h3>
                        {isPopular ? (
                          <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-950">
                            {plan.badgeText || 'Popular'}
                          </span>
                        ) : null}
                      </div>

                      <p className="mt-2 min-h-[36px] text-xs leading-relaxed text-ink-600">
                        {plan.tagline}
                      </p>

                      <div className="mt-4 flex items-baseline gap-1">
                        <span
                          key={`${plan.plan}-${billingCycle}`}
                          className="billing-price-enter font-display text-3xl font-extrabold tracking-tight text-ink-950"
                        >
                          {displayPrice === 0
                            ? '₹0'
                            : `₹${displayPrice.toLocaleString('en-IN')}`}
                        </span>
                        <span className="text-xs text-ink-500">
                          {plan.monthlyPriceInr === 0
                            ? '/ forever'
                            : billingCycle === 'annual'
                              ? '/ year'
                              : '/ month'}
                        </span>
                      </div>
                      {plan.monthlyPriceInr > 0 ? (
                        <p className="mt-1 text-[11px] font-medium text-ink-500">
                          + 18% GST
                        </p>
                      ) : null}

                      <ul className="mt-5 space-y-2 border-t border-line/80 pt-4 text-xs text-ink-700">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6">
                      {isDemo ? (
                        <button
                          type="button"
                          onClick={() => billing.handleOpenAuthOnly('register')}
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line-strong bg-surface px-4 py-2.5 text-xs font-semibold text-ink-900 transition hover:bg-ink-50 sm:text-sm"
                        >
                          Start Free <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      ) : isCurrent ? (
                        <a
                          href={`${billing.appConsoleUrl}/workspace`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-brand-400 bg-brand-50 px-4 py-2.5 text-xs font-semibold text-brand-800 transition hover:bg-brand-100 sm:text-sm"
                        >
                          Current Plan <ArrowRight className="h-3.5 w-3.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            billing.handlePlanSelect(plan, billingCycle)
                          }
                          className={`cta-sheen inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold transition sm:text-sm ${
                            isPopular
                              ? 'bg-brand-500 text-ink-950 hover:bg-brand-400'
                              : 'bg-ink-950 text-white hover:bg-ink-800'
                          }`}
                        >
                          Choose {plan.label} <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>

          <div className="mt-6 text-center">
            <Link
              href="/pricing"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
            >
              Compare all limits, add-ons &amp; account upgrades{' '}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Configurable Comparison Table (edit `site.config.ts`) */}
          <Reveal delay={100}>
            <div className="mt-12 overflow-x-auto rounded-2xl border border-line bg-surface shadow-card-soft">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-ink-50/70">
                    <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-ink-500">
                      {siteConfig.comparison.columns.feature}
                    </th>
                    <th className="px-5 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-ink-500">
                      {siteConfig.comparison.columns.marketplace}
                    </th>
                    <th className="px-5 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-ink-700">
                      {siteConfig.comparison.columns.customWebsite}
                    </th>
                    <th className="px-5 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-brand-700">
                      {siteConfig.comparison.columns.classroot}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {siteConfig.comparison.rows.map((row) => (
                    <tr key={row.label} className="transition hover:bg-ink-50/50">
                      <td className="px-5 py-3.5 text-xs font-medium text-ink-800 sm:text-sm">
                        {row.label}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <ComparisonCell value={row.marketplace} />
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <ComparisonCell value={row.customWebsite} />
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        <ComparisonCell value={row.classroot} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Configurable FAQ (edit `site.config.ts`) */}
      <FaqSection />

      {/* Final Dark CTA Band */}
      <section className="relative overflow-hidden bg-surface-dark py-16 text-white sm:py-20">
        <div className="bg-dark-grid pointer-events-none absolute inset-0 opacity-70" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-60 w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-500/15 blur-3xl"
        />
        <Reveal className="relative mx-auto max-w-2xl px-5 text-center sm:px-6">
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Ready to launch your own online academy?
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-sm leading-relaxed text-ink-400 sm:text-base">
            Bring your students, your brand, and your courses to{' '}
            {themeConfig.brand.name} — and keep 100% of what you earn.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/pricing"
              className="cta-sheen inline-flex items-center gap-2 rounded-full bg-brand-500 px-6 py-3.5 text-sm font-semibold text-ink-950 transition hover:-translate-y-0.5 hover:bg-brand-400"
            >
              Start Free Today <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Talk to Our Team
            </Link>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
