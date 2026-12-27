'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, TrendingUp } from 'lucide-react';
import { Reveal } from '@/components/Reveal';

type Currency = 'INR' | 'USD';

export function CommissionCalculator() {
  const [currency, setCurrency] = useState<Currency>('INR');
  const [studentsPerMonth, setStudentsPerMonth] = useState(120);
  const [coursePrice, setCoursePrice] = useState(2999);

  const isInr = currency === 'INR';
  const minPrice = isInr ? 499 : 19;
  const maxPrice = isInr ? 25000 : 500;
  const stepPrice = isInr ? 100 : 5;

  const handleCurrencyChange = (next: Currency) => {
    if (next === currency) return;
    setCurrency(next);
    setCoursePrice(next === 'INR' ? 2999 : 49);
  };

  const monthlyRevenue = studentsPerMonth * coursePrice;
  const annualRevenue = monthlyRevenue * 12;
  const annualCommissionLost = Math.round(annualRevenue * 0.2);

  const fmt = (val: number) =>
    isInr
      ? `₹${val.toLocaleString('en-IN')}`
      : `$${val.toLocaleString('en-US')}`;

  return (
    <section
      id="calculator"
      className="scroll-mt-20 border-b border-line/70 bg-canvas py-16 sm:py-24"
    >
      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            Keep What You Earn
          </span>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-ink-950 sm:text-4xl">
            See how much a 20% commission costs your academy.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-600 sm:text-base">
            Other course platforms take a share of every admission. On ClassRoot,
            every rupee goes directly to you.
          </p>
        </Reveal>

        <Reveal delay={100}>
          <div className="mt-10 grid gap-5 lg:grid-cols-12">
          {/* Sliders panel */}
          <div className="rounded-3xl border border-line bg-surface p-6 shadow-card-soft sm:p-8 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold text-ink-950">
                Estimate your yearly savings
              </h3>
              <div className="inline-flex rounded-xl bg-ink-100 p-1">
                {(['INR', 'USD'] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => handleCurrencyChange(curr)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      currency === curr
                        ? 'bg-surface text-ink-950 shadow-sm'
                        : 'text-ink-500 hover:text-ink-900'
                    }`}
                  >
                    {curr === 'INR' ? '₹ INR' : '$ USD'}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-8 space-y-8">
              <div>
                <div className="mb-3 flex items-baseline justify-between">
                  <label
                    htmlFor="calc-students"
                    className="text-sm font-medium text-ink-700"
                  >
                    New students per month
                  </label>
                  <span className="font-mono text-xl font-bold text-ink-950">
                    {studentsPerMonth.toLocaleString()}
                  </span>
                </div>
                <input
                  id="calc-students"
                  type="range"
                  min={10}
                  max={1000}
                  step={10}
                  value={studentsPerMonth}
                  onChange={(e) => setStudentsPerMonth(Number(e.target.value))}
                  className="lms-slider"
                />
                <div className="mt-2 flex justify-between font-mono text-[11px] text-ink-400">
                  <span>10</span>
                  <span>500</span>
                  <span>1,000</span>
                </div>
              </div>

              <div>
                <div className="mb-3 flex items-baseline justify-between">
                  <label
                    htmlFor="calc-price"
                    className="text-sm font-medium text-ink-700"
                  >
                    Average course fee
                  </label>
                  <span className="font-mono text-xl font-bold text-ink-950">
                    {fmt(coursePrice)}
                  </span>
                </div>
                <input
                  id="calc-price"
                  type="range"
                  min={minPrice}
                  max={maxPrice}
                  step={stepPrice}
                  value={coursePrice}
                  onChange={(e) => setCoursePrice(Number(e.target.value))}
                  className="lms-slider"
                />
                <div className="mt-2 flex justify-between font-mono text-[11px] text-ink-400">
                  <span>{fmt(minPrice)}</span>
                  <span>{fmt(Math.round((minPrice + maxPrice) / 2))}</span>
                  <span>{fmt(maxPrice)}</span>
                </div>
              </div>
            </div>

            <p className="mt-7 border-t border-line pt-4 text-[11px] leading-relaxed text-ink-500">
              * Based on a typical 20% platform commission. Standard payment
              gateway processing fees apply as usual.
            </p>
          </div>

          {/* Savings result panel */}
          <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-line-dark bg-surface-dark p-6 text-white shadow-brand-glow sm:p-8 lg:col-span-5">
            <div className="bg-dark-grid pointer-events-none absolute inset-0 opacity-60" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-brand-500/20 blur-3xl"
            />

            <div className="relative">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/15 px-3 py-1 text-xs font-semibold text-brand-300 ring-1 ring-brand-500/30">
                <TrendingUp className="h-3.5 w-3.5" />
                Extra income you keep
              </div>

              <p className="mt-5 font-display text-4xl font-extrabold tracking-tight text-white">
                {fmt(annualCommissionLost)}
              </p>
              <p className="mt-2 text-sm text-ink-400">
                Saved every year compared to a 20% marketplace fee.
              </p>

              <div className="mt-7 space-y-3 border-t border-white/10 pt-5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">Yearly course sales</span>
                  <span className="font-mono font-semibold text-white">
                    {fmt(annualRevenue)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">Marketplace cut (20%)</span>
                  <span className="font-mono font-semibold text-status-danger">
                    -{fmt(annualCommissionLost)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-400">ClassRoot cut</span>
                  <span className="font-mono font-semibold text-brand-400">
                    {fmt(0)} (0%)
                  </span>
                </div>
              </div>
            </div>

            <Link
              href="/pricing"
              className="cta-sheen relative mt-8 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-brand-400"
            >
              Start Keeping 100% <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
