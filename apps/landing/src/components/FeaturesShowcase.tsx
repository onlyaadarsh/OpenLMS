'use client';

import React, { useState } from 'react';
import {
  Award,
  Check,
  CreditCard,
  Film,
  Globe,
  Lock,
  QrCode,
  Sparkles,
} from 'lucide-react';
import { Reveal } from '@/components/Reveal';

type TabId = 'branding' | 'courses' | 'payments' | 'ai-assistant' | 'certificates';

interface FeatureTab {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  bullets: string[];
}

const TABS: FeatureTab[] = [
  {
    id: 'branding',
    label: 'Your Brand',
    icon: Globe,
    title: 'Your academy name front and center — never ours.',
    description:
      'Start immediately with yourname.classroot.in, or connect your own website domain like learn.youracademy.in so students always see your logo, your colors, and your brand.',
    bullets: [
      'Custom domain with automatic padlock security',
      'Customize colors, fonts, logo & landing page blocks',
      'Clean, fast student experience on phone & laptop',
    ],
  },
  {
    id: 'courses',
    label: 'Classes & Videos',
    icon: Film,
    title: 'Record once. Teach thousands smoothly.',
    description:
      'Upload recorded classes straight from your laptop — we optimize them automatically for smooth HD playback even on slow mobile data. Prefer unlisted YouTube links? Paste them in seconds.',
    bullets: [
      'Organize batches into chapters, lessons, PDFs & quizzes',
      'Students resume right where they left off',
      'Downloadable notes & protected lesson playback',
    ],
  },
  {
    id: 'payments',
    label: '0% Commission',
    icon: CreditCard,
    title: 'Keep 100% of every student fee.',
    description:
      'Link your own Razorpay, Cashfree, Stripe, or PayPal account in minutes. When a student pays for your course, the money settles directly into your bank — we never take a cut.',
    bullets: [
      'Accept UPI, debit/credit cards, net banking & global cards',
      'Create festival offers, coupons & discount codes',
      'Instant student enrollment & order receipts',
    ],
  },
  {
    id: 'ai-assistant',
    label: 'AI Doubt Help',
    icon: Sparkles,
    title: 'Answer student doubts 24×7 from your own lessons.',
    description:
      'When a student gets stuck while revising at 11 PM, your AI Doubt Assistant gives clear answers based strictly on your course notes and video lessons — saving you hours every week.',
    bullets: [
      'Answers stay accurate and grounded in your syllabus',
      'Shows the exact lesson source so students can revise',
      'Zero extra per-student AI charges from ClassRoot',
    ],
  },
  {
    id: 'certificates',
    label: 'Certificates',
    icon: Award,
    title: 'Reward students with shareable certificates.',
    description:
      'Automatically issue crisp, branded certificates the moment a student finishes your course or clears your final quiz — complete with a unique verification link they can share on LinkedIn.',
    bullets: [
      'Add your academy logo, signature & custom title',
      'Unique verification link & QR code on every certificate',
      'Delivered automatically to the student’s email',
    ],
  },
];

function TabMockup({ active }: { active: TabId }) {
  if (active === 'branding') {
    return (
      <div className="space-y-3.5">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-card-soft">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
            Your Academy Website
          </p>
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-brand-200 bg-brand-50/70 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-brand-600" />
              <span className="truncate font-mono text-xs font-semibold text-ink-900">
                learn.youracademy.in
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">
              Live &amp; Secure
            </span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {['Your Logo', 'Your Colors', 'Mobile Ready'].map((item) => (
              <div
                key={item}
                className="rounded-lg bg-ink-50 px-2 py-2 text-[11px] font-semibold text-ink-700"
              >
                {item}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface p-4 shadow-card-soft">
          <span className="text-xs font-medium text-ink-600">
            One-click academy theme
          </span>
          <div className="flex items-center gap-1.5">
            <span className="h-5 w-5 rounded-full bg-brand-500 ring-2 ring-brand-200" />
            <span className="h-5 w-5 rounded-full bg-accent-500" />
            <span className="h-5 w-5 rounded-full bg-ink-950" />
            <span className="h-5 w-5 rounded-full border border-line bg-canvas" />
          </div>
        </div>
      </div>
    );
  }

  if (active === 'courses') {
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-card-soft">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-ink-900">
              Video Quality Ready
            </span>
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
              Auto-Adjusted
            </span>
          </div>
          <div className="mt-3 space-y-2.5">
            {[
              { q: 'Full HD (Wi-Fi & Laptop)', pct: 'Ready' },
              { q: 'HD (4G / 5G Mobile)', pct: 'Ready' },
              { q: 'Data Saver (Slow Networks)', pct: 'Ready' },
            ].map((row) => (
              <div key={row.q} className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="font-medium text-ink-700">{row.q}</span>
                  <span className="font-semibold text-brand-600">{row.pct}</span>
                </div>
                <div className="h-1.5 rounded-full bg-ink-100">
                  <div className="h-full w-full rounded-full bg-brand-500" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-3 text-xs text-ink-600 shadow-card-soft">
          Supports <span className="font-semibold text-ink-900">Unlisted YouTube</span> links, downloadable PDF notes, and practice quizzes.
        </div>
      </div>
    );
  }

  if (active === 'payments') {
    return (
      <div className="rounded-xl border border-line bg-surface p-5 shadow-card-soft">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">
          Student Fee Received
        </p>
        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="font-display text-2xl font-extrabold text-ink-950">
            ₹4,999
          </span>
          <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-[11px] font-bold text-brand-800">
            0% Commission
          </span>
        </div>
        <div className="mt-4 space-y-2.5 border-t border-line pt-3 text-xs">
          <div className="flex justify-between text-ink-600">
            <span>ClassRoot commission</span>
            <span className="font-mono font-semibold text-brand-600">₹0</span>
          </div>
          <div className="flex justify-between text-ink-600">
            <span>Payment method</span>
            <span className="font-medium text-ink-900">UPI / Razorpay</span>
          </div>
          <div className="flex justify-between text-ink-600">
            <span>Settlement</span>
            <span className="font-semibold text-brand-600">Direct to your bank</span>
          </div>
        </div>
      </div>
    );
  }

  if (active === 'ai-assistant') {
    return (
      <div className="rounded-xl border border-line bg-surface p-4 shadow-card-soft">
        <div className="rounded-lg bg-ink-100 px-3 py-2 text-xs text-ink-800">
          Sir, how do I find the equivalent capacitance when two capacitors are in parallel?
        </div>
        <div className="mt-3 rounded-lg border border-brand-200 bg-brand-50/70 p-3 text-xs leading-relaxed text-ink-800">
          <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-brand-800">
            <Sparkles className="h-3.5 w-3.5" />
            AI Doubt Assistant
          </div>
          In a parallel connection, the voltage across both capacitors stays the
          same, so you simply add their values: <span className="font-semibold">C = C₁ + C₂</span>.
          <div className="mt-2 inline-flex items-center rounded-md bg-surface px-2 py-0.5 text-[10px] font-medium text-ink-600 ring-1 ring-line">
            From your Class 02 · Capacitors lesson
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-5 shadow-card-soft">
      <div className="rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/40 p-5 text-center">
        <Award className="mx-auto h-7 w-7 text-brand-600" />
        <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-brand-700">
          Certificate of Completion
        </p>
        <p className="mt-1 font-display text-lg font-extrabold text-ink-950">
          Ananya Sharma
        </p>
        <p className="mt-0.5 text-xs text-ink-600">
          Completed Class 12 Physics Mastery Batch
        </p>
        <div className="mt-4 flex items-center justify-center gap-2 border-t border-brand-200/70 pt-3">
          <QrCode className="h-4 w-4 text-ink-700" />
          <span className="text-[11px] font-medium text-ink-500">
            Verified Certificate · Shareable on LinkedIn
          </span>
        </div>
      </div>
    </div>
  );
}

export function FeaturesShowcase() {
  const [activeTab, setActiveTab] = useState<TabId>('branding');
  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <section
      id="features"
      className="scroll-mt-20 border-b border-line/70 bg-surface py-16 sm:py-24"
    >
      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <Reveal className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            Made for Teachers &amp; Coaching
          </span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
            Everything you need to run your academy.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-600 sm:text-base">
            From uploading recorded classes to collecting fees and helping
            students revise — all under your own brand.
          </p>
        </Reveal>

        {/* Tab buttons */}
        <div className="no-scrollbar mt-9 flex items-center justify-start gap-2 overflow-x-auto pb-2 sm:justify-center">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  isActive
                    ? 'border-ink-950 bg-ink-950 text-white shadow-sm'
                    : 'border-line bg-canvas text-ink-600 hover:border-line-strong hover:text-ink-950'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-brand-400' : 'text-ink-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Active showcase card */}
        <Reveal delay={80}>
          <div
            key={activeTab}
            className="tab-panel-enter mt-7 grid items-center gap-8 rounded-3xl border border-line bg-canvas p-6 shadow-card-soft sm:p-9 lg:grid-cols-12"
          >
          <div className="space-y-4 lg:col-span-6">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-200/70">
              <current.icon className="h-5 w-5" />
            </div>
            <h3 className="font-display text-2xl font-bold tracking-tight text-ink-950">
              {current.title}
            </h3>
            <p className="text-sm leading-relaxed text-ink-600">
              {current.description}
            </p>
            <ul className="space-y-2.5 pt-1">
              {current.bullets.map((bullet) => (
                <li
                  key={bullet}
                  className="flex items-start gap-2.5 text-sm text-ink-700"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                    <Check className="h-3 w-3" />
                  </span>
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-6">
            <TabMockup active={activeTab} />
          </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
