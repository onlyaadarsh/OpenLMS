'use client';

import React, { createContext, useContext } from 'react';
import { AuthCheckoutModal } from '@/components/AuthCheckoutModal';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { useSaasBilling } from '@/lib/use-saas-billing';

type BillingContextValue = ReturnType<typeof useSaasBilling>;

const BillingContext = createContext<BillingContextValue | null>(null);

export function useBillingContext(): BillingContextValue {
  const ctx = useContext(BillingContext);
  if (!ctx) {
    throw new Error('useBillingContext must be used inside SiteShellProvider');
  }
  return ctx;
}

/**
 * Single persistent layout shell mounted in `src/app/layout.tsx` so every
 * route (`/`, `/pricing`, `/contact`, `/terms`, `/refunds`) renders the exact
 * same compact header, footer, auth state, and checkout modal.
 */
export function SiteShellProvider({ children }: { children: React.ReactNode }) {
  const billing = useSaasBilling();

  return (
    <BillingContext.Provider value={billing}>
      <div className="flex min-h-screen flex-col bg-canvas text-ink-950">
        <SiteHeader
          authChecked={billing.authChecked}
          actor={billing.actor}
          entitledPlan={billing.entitledPlan}
          plans={billing.plans}
          appConsoleUrl={billing.appConsoleUrl}
          onGetStarted={() => billing.handleOpenAuthOnly('login')}
          onSignOut={billing.handleSignOut}
        />

        <div className="flex-1">{children}</div>

        <SiteFooter />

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
    </BillingContext.Provider>
  );
}
