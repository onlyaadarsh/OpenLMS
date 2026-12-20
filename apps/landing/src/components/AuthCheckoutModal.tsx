'use client';

import React from 'react';
import { X } from 'lucide-react';
import type { PlanEntitlements } from '@openlms/types';
import type { LandingActor } from '@/lib/use-saas-billing';

interface AuthCheckoutModalProps {
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  actor: LandingActor | null;
  pendingPlan: PlanEntitlements | null;
  billingCycle?: 'monthly' | 'annual';
  authMode: 'login' | 'register';
  setAuthMode: (mode: 'login' | 'register') => void;
  firstName: string;
  setFirstName: (v: string) => void;
  lastName: string;
  setLastName: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  busy: boolean;
  error: string | null;
  setError: (v: string | null) => void;
  appConsoleUrl: string;
  onAuthSubmit: (e: React.FormEvent) => Promise<void>;
  onStartCheckout: (
    plan: PlanEntitlements,
    actor: LandingActor,
    billingCycle?: 'monthly' | 'annual',
  ) => Promise<void>;
}

export function AuthCheckoutModal({
  modalOpen,
  setModalOpen,
  actor,
  pendingPlan,
  billingCycle = 'monthly',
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
  appConsoleUrl,
  onAuthSubmit,
  onStartCheckout,
}: AuthCheckoutModalProps) {
  if (!modalOpen) return null;
  const price = pendingPlan
    ? billingCycle === 'annual'
      ? pendingPlan.annualPriceInr
      : pendingPlan.monthlyPriceInr
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {actor && pendingPlan
                ? `Upgrade to ${pendingPlan.label}`
                : authMode === 'login'
                  ? 'Sign in to ClassRoot'
                  : 'Create ClassRoot Account'}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              {actor && pendingPlan
                ? `Logged in as ${actor.email}. Complete your ${billingCycle} checkout to activate this plan.`
                : pendingPlan
                  ? `Sign in or create an account first to activate ${pendingPlan.label}.`
                  : 'Uses your ClassRoot account.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {actor && pendingPlan ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">
                {pendingPlan.label} Plan — ₹
                {price.toLocaleString('en-IN')}/{billingCycle === 'annual' ? 'year' : 'month'}
              </p>
              {price > 0 ? (
                <p className="mt-1 text-slate-600">+ 18% GST at checkout</p>
              ) : null}
              <p className="mt-1">{pendingPlan.tagline}</p>
            </div>

            {error ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onStartCheckout(pendingPlan, actor, billingCycle)
              }
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy
                ? 'Starting Checkout...'
                : `Pay & Launch on ${appConsoleUrl.replace(/^https?:\/\//, '')}`}
            </button>
          </div>
        ) : (
          <form onSubmit={onAuthSubmit} className="mt-5 space-y-4">
            {authMode === 'register' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    First Name
                  </label>
                  <input
                    required
                    minLength={2}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Last Name
                  </label>
                  <input
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-600"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@domain.com"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Password
              </label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-600"
              />
            </div>

            {error ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy
                ? 'Please wait...'
                : pendingPlan
                  ? `Continue to ${pendingPlan.label} Checkout`
                  : authMode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
            </button>

            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthMode(authMode === 'login' ? 'register' : 'login');
              }}
              className="w-full text-center text-xs text-slate-600 hover:text-slate-900"
            >
              {authMode === 'login'
                ? "Don't have an account? Create one"
                : 'Already have an account? Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
