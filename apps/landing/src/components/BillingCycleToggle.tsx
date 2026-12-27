'use client';

import { Sparkles } from 'lucide-react';

export type BillingCycle = 'monthly' | 'annual';

export function BillingCycleToggle({
  value,
  onChange,
}: {
  value: BillingCycle;
  onChange: (value: BillingCycle) => void;
}) {
  const isAnnual = value === 'annual';

  return (
    <div
      role="group"
      aria-label="Billing cycle"
      className="relative inline-grid grid-cols-2 items-center rounded-full border border-line bg-ink-100/90 p-1 shadow-inner"
    >
      {/* Smooth sliding obsidian thumb */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-ink-950 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          isAnnual ? 'translate-x-full' : 'translate-x-0'
        }`}
      />

      <button
        type="button"
        aria-pressed={!isAnnual}
        onClick={() => onChange('monthly')}
        className={`relative z-10 inline-flex items-center justify-center whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold transition-colors duration-200 sm:text-sm ${
          !isAnnual ? 'text-white' : 'text-ink-600 hover:text-ink-950'
        }`}
      >
        Monthly
      </button>

      <button
        type="button"
        aria-pressed={isAnnual}
        onClick={() => onChange('annual')}
        className={`relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold transition-colors duration-200 sm:text-sm ${
          isAnnual ? 'text-white' : 'text-ink-600 hover:text-ink-950'
        }`}
      >
        <span>Annual</span>
        <span
          className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
            isAnnual
              ? 'bg-brand-500 text-ink-950'
              : 'bg-brand-100 text-brand-800'
          }`}
        >
          <Sparkles className="h-2.5 w-2.5" />
          -17%
        </span>
      </button>
    </div>
  );
}
