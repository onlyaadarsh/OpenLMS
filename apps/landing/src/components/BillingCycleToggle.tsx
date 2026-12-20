'use client';

export type BillingCycle = 'monthly' | 'annual';

export function BillingCycleToggle({
  value,
  onChange,
}: {
  value: BillingCycle;
  onChange: (value: BillingCycle) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Billing cycle"
        className="relative isolate inline-flex rounded-xl bg-slate-100 p-1"
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-out motion-reduce:transition-none ${
            value === 'annual' ? 'translate-x-full' : 'translate-x-0'
          }`}
        />
        <button
          type="button"
          aria-pressed={value === 'monthly'}
          onClick={() => onChange('monthly')}
          className={`relative z-10 min-w-24 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            value === 'monthly' ? 'text-slate-900' : 'text-slate-500'
          }`}
        >
          Monthly
        </button>
        <button
          type="button"
          aria-pressed={value === 'annual'}
          onClick={() => onChange('annual')}
          className={`relative z-10 min-w-24 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            value === 'annual' ? 'text-slate-900' : 'text-slate-500'
          }`}
        >
          Annual
        </button>
      </div>
      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
        Save 2 Months
      </span>
    </div>
  );
}
