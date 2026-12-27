'use client';

import React from 'react';
import { X } from 'lucide-react';
import type { PlanEntitlements } from '@openlms/types';
import type { LandingActor } from '@/lib/use-saas-billing';
import { themeConfig } from '../../theme.config';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-mockup">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-ink-950">
              {actor && pendingPlan
                ? `Upgrade to ${pendingPlan.label}`
                : authMode === 'login'
                  ? `Sign in to ${themeConfig.brand.name}`
                  : `Create ${themeConfig.brand.name} Account`}
            </h3>
            <p className="mt-1 text-xs text-ink-600">
              {actor && pendingPlan
                ? `Logged in as ${actor.email}. Complete your ${billingCycle} checkout to activate this plan.`
                : pendingPlan
                  ? `Sign in or create an account first to activate ${pendingPlan.label}.`
                  : `Uses your ${themeConfig.brand.name} account.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            className="rounded-lg p-1 text-ink-400 transition hover:bg-ink-100 hover:text-ink-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {actor && pendingPlan ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border border-line bg-canvas p-4 text-xs text-ink-700">
              <p className="font-semibold text-ink-950">
                {pendingPlan.label} Plan — ₹
                {price.toLocaleString('en-IN')}/
                {billingCycle === 'annual' ? 'year' : 'month'}
              </p>
              {price > 0 ? (
                <p className="mt-1 text-ink-600">+ 18% GST at checkout</p>
              ) : null}
              <p className="mt-1">{pendingPlan.tagline}</p>
            </div>

            {error ? (
              <p className="rounded-lg border border-status-danger-border bg-status-danger-soft px-3 py-2 text-xs text-status-danger">
                {error}
              </p>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void onStartCheckout(pendingPlan, actor, billingCycle)
              }
              className="w-full rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 transition hover:bg-brand-400 disabled:opacity-60"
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
                  <label className="block text-xs font-medium text-ink-700">
                    First Name
                  </label>
                  <input
                    required
                    minLength={2}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink-950 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-700">
                    Last Name
                  </label>
                  <input
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink-950 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-ink-700">
                Email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@domain.com"
                className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink-950 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-700">
                Password
              </label>
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink-950 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            {error ? (
              <p className="rounded-lg border border-status-danger-border bg-status-danger-soft px-3 py-2 text-xs text-status-danger">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-ink-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ink-800 disabled:opacity-60"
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
              className="w-full text-center text-xs text-ink-600 hover:text-ink-950"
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
