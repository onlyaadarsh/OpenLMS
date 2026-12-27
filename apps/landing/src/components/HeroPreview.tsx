'use client';

import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Lock,
  Play,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';

const PREVIEW_LESSONS = [
  { id: '01', title: 'Electrostatics — Core Concepts', duration: '38 min', done: true },
  { id: '02', title: 'Electric Potential & Capacitors', duration: '52 min', active: true },
  { id: '03', title: 'Practice Problems & PYQ Session', duration: '45 min', done: false },
];

const PAYMENT_OPTIONS = ['UPI', 'Razorpay', 'Cashfree', 'Stripe', 'PayPal'];

export function HeroPreview() {
  const [domainMode, setDomainMode] = useState<'custom' | 'subdomain'>('custom');

  return (
    <div className="mx-auto mt-12 max-w-[920px] lg:mt-14">
      {/* Live status pills cleanly above the preview — never overlap inner content */}
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2.5 sm:justify-between">
        <div className="pill-float inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs shadow-card-soft">
          <Wallet className="h-3.5 w-3.5 text-brand-600" />
          <span className="text-ink-500">Direct Payout:</span>
          <span className="font-mono font-semibold text-ink-950">₹4,999</span>
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
            0% fee
          </span>
        </div>

        <div className="pill-float-slow inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs shadow-card-soft">
          <Sparkles className="h-3.5 w-3.5 text-accent-600" />
          <span className="text-ink-500">AI Doubt Assistant:</span>
          <span className="font-semibold text-ink-950">
            Replied in <span className="font-mono text-brand-600">1.1s</span>
          </span>
        </div>
      </div>

      {/* Browser window mockup */}
      <div className="overflow-hidden rounded-2xl border border-line/90 bg-surface shadow-mockup">
        {/* Chrome bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-ink-50/90 px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-ink-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-ink-300" />
            <span className="h-2.5 w-2.5 rounded-full bg-ink-300" />
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1 text-xs shadow-card-soft">
            <Lock className="h-3 w-3 shrink-0 text-brand-600" />
            <span className="font-mono text-[11px] text-ink-700 sm:text-xs">
              {domainMode === 'custom'
                ? 'learn.apexcoaching.in'
                : 'apexcoaching.classroot.in'}
            </span>
            <button
              type="button"
              onClick={() =>
                setDomainMode((m) => (m === 'custom' ? 'subdomain' : 'custom'))
              }
              className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[10px] font-semibold text-ink-700 transition hover:bg-brand-100 hover:text-brand-800"
            >
              Switch
            </button>
          </div>

          <span className="hidden items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-[10px] font-semibold text-brand-700 ring-1 ring-brand-200/70 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            Your Brand Only
          </span>
        </div>

        {/* Storefront interior */}
        <div className="grid gap-5 p-4 sm:p-6 lg:grid-cols-12">
          {/* Left: Video player & lessons */}
          <div className="space-y-3 lg:col-span-7">
            <div className="relative overflow-hidden rounded-xl bg-surface-dark p-5 text-white">
              <div className="bg-dark-grid pointer-events-none absolute inset-0 opacity-60" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-brand-500/20 blur-3xl"
              />
              <div className="relative flex flex-col justify-between gap-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-brand-300 ring-1 ring-white/10">
                    Smooth HD Playback
                  </span>
                  <span className="font-mono text-[11px] text-ink-400">
                    Class 02 / 14
                  </span>
                </div>

                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-brand-400">
                      Physics · Batch 2026
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold tracking-tight sm:text-lg">
                      Electric Potential &amp; Capacitors
                    </h3>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500 text-ink-950 shadow-brand-pill">
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </div>
                </div>

                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-brand-400 to-accent-400" />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {PREVIEW_LESSONS.map((lesson) => (
                <div
                  key={lesson.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                    lesson.active
                      ? 'border-brand-300 bg-brand-50/70 text-ink-950'
                      : 'border-line bg-ink-50/50 text-ink-600'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {lesson.done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600" />
                    ) : (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          lesson.active ? 'bg-brand-500' : 'bg-ink-300'
                        }`}
                      />
                    )}
                    <span className="font-mono text-[11px] text-ink-400">
                      {lesson.id}
                    </span>
                    <span
                      className={`truncate ${
                        lesson.active ? 'font-semibold' : 'font-medium'
                      }`}
                    >
                      {lesson.title}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-ink-500">
                    {lesson.duration}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Stats, AI doubt assistant, Certificate */}
          <div className="flex flex-col justify-between gap-3 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-line bg-ink-50/60 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-500">
                  <Users className="h-3.5 w-3.5 text-ink-400" />
                  Students
                </div>
                <p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-ink-950">
                  1,284
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-brand-600">
                  +18% this month
                </p>
              </div>

              <div className="rounded-xl border border-brand-200/80 bg-brand-50/60 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-brand-800">
                  <Wallet className="h-3.5 w-3.5 text-brand-600" />
                  Platform Cut
                </div>
                <p className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-ink-950">
                  0%
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-brand-700">
                  Direct to bank
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface p-3.5 shadow-card-soft">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <p className="text-xs font-semibold text-ink-900">
                  24×7 AI Doubt Assistant
                </p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-600">
                &ldquo;When capacitors are connected in parallel, the voltage
                stays equal across each branch — so total capacitance simply
                adds up.&rdquo;
              </p>
              <p className="mt-2 text-[10px] font-medium text-ink-400">
                Answered directly from your Class 02 notes
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-ink-50/60 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-600 shadow-card-soft ring-1 ring-line">
                  <Award className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-ink-950">
                    Completion Certificate
                  </p>
                  <p className="text-[11px] text-ink-500">
                    Auto-sent with verify link
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold text-brand-800">
                Ready
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Payment methods strip */}
      <div className="mt-6 flex flex-col items-center gap-2.5 text-center">
        <p className="text-xs font-medium text-ink-500">
          Accept student fees directly into your bank · 0% platform commission
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {PAYMENT_OPTIONS.map((gw) => (
            <span
              key={gw}
              className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink-700 shadow-card-soft"
            >
              {gw}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
