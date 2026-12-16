'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  Receipt,
  Tag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
  withBasePath,
} from '@/lib/client/tenant-client';

interface CheckoutOptionGateway {
  provider: string;
  displayLabel: string;
  mode: string;
  supportedCurrencies: string[];
}

interface CheckoutOptionsResponse {
  routingMode: string;
  defaultCurrency: string;
  checkoutSettings: {
    collectBillingAddress: boolean;
    collectTaxId: boolean;
    customConsentText?: string;
    taxRatePercent: number;
  };
  gateways: CheckoutOptionGateway[];
  recommendedProvider: string | null;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, any>) => {
      open: () => void;
    };
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => {
      checkout: (options: {
        paymentSessionId: string;
        returnUrl?: string;
        redirectTarget?: '_self' | '_blank' | '_modal';
      }) => Promise<{
        error?: { message?: string };
        redirect?: boolean;
        paymentDetails?: Record<string, unknown>;
      }>;
    };
  }
}

async function loadExternalScript(
  src: string,
  isReady: () => boolean,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isReady()) return true;
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${src}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(isReady()), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function submitSignedEpayForm(
  checkoutUrl: string,
  fields: Record<string, string>,
) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = checkoutUrl;
  form.style.display = 'none';

  for (const [key, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
}

export function PaidCheckoutPanel({
  courseId,
  courseSlug,
  price,
  currency,
  onSuccess,
  onAuthRequired,
}: {
  courseId: string;
  courseSlug: string;
  price: number;
  currency: string;
  onSuccess: () => void;
  onAuthRequired: () => void;
}) {
  const { tenant, theme, basePath } = useTenantContext();

  const [options, setOptions] = useState<CheckoutOptionsResponse | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [couponCode, setCouponCode] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [addressLine1, setAddressLine1] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualResult, setManualResult] = useState<{
    invoiceNumber: string;
    instructions: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingOptions(true);
    fetch(
      `/api/v1/payments/checkout-options?currency=${encodeURIComponent(currency || 'USD')}`,
      {
        headers: buildTenantClientHeaders(tenant.slug),
        cache: 'no-store',
      },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CheckoutOptionsResponse | null) => {
        if (cancelled) return;
        setOptions(data);
        if (data?.recommendedProvider) {
          setSelectedProvider(data.recommendedProvider);
        } else if (data?.gateways?.[0]?.provider) {
          setSelectedProvider(data.gateways[0].provider);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOptions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currency, tenant.slug]);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const returnUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${withBasePath(basePath, `/courses/${courseSlug}`)}`
          : undefined;

      const res = await fetch('/api/v1/payments/checkout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          courseId,
          provider: selectedProvider || undefined,
          currency: currency || undefined,
          couponCode: couponCode.trim() || undefined,
          returnUrl,
          cancelUrl: returnUrl,
          billingDetails: {
            companyName: companyName || undefined,
            taxId: taxId || undefined,
            addressLine1: addressLine1 || undefined,
          },
        }),
      });

      if (res.status === 401) {
        onAuthRequired();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(extractApiErrorMessage(data, 'Unable to start checkout.'));
        return;
      }

      const action = data.action;
      if (!action) {
        setError('Checkout response did not include an action.');
        return;
      }

      if (action.type === 'free_coupon_enrolled') {
        onSuccess();
        return;
      }

      if (action.type === 'redirect_url') {
        window.location.assign(action.checkoutUrl);
        return;
      }

      if (action.type === 'redirect_form') {
        submitSignedEpayForm(action.checkoutUrl, action.fields);
        return;
      }

      if (action.type === 'manual_instructions') {
        setManualResult({
          invoiceNumber: action.invoiceNumber,
          instructions: action.instructions,
        });
        return;
      }

      const verifyGatewayPayment = async (
        orderId: string,
        provider: string,
        payload: Record<string, unknown>,
        fallbackMessage: string,
      ) => {
        const verifyRes = await fetch('/api/v1/payments/verify', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildTenantClientHeaders(tenant.slug),
          },
          body: JSON.stringify({
            orderId,
            provider,
            payload,
          }),
        });
        const verified = await verifyRes.json().catch(() => ({}));
        if (verifyRes.ok && verified.verified) {
          onSuccess();
        } else {
          setError(
            extractApiErrorMessage(
              verified.failureReason || verified,
              fallbackMessage,
            ),
          );
        }
      };

      if (action.type === 'razorpay_modal') {
        const loaded = await loadExternalScript(
          'https://checkout.razorpay.com/v1/checkout.js',
          () => Boolean(window.Razorpay),
        );
        if (!loaded || !window.Razorpay) {
          setError('Unable to load Razorpay Checkout modal.');
          return;
        }
        const rzp = new window.Razorpay({
          key: action.keyId,
          amount: action.amountMinor,
          currency: action.currency,
          order_id: action.orderId,
          name: theme.branding.brandName || tenant.name,
          handler: async (rzpRes: Record<string, string>) => {
            await verifyGatewayPayment(
              data.orderId,
              'razorpay',
              rzpRes,
              'Razorpay payment verification failed.',
            );
          },
        });
        rzp.open();
        return;
      }

      if (action.type === 'cashfree_modal') {
        const loaded = await loadExternalScript(
          'https://sdk.cashfree.com/js/v3/cashfree.js',
          () => Boolean(window.Cashfree),
        );
        if (!loaded || !window.Cashfree) {
          setError('Unable to load Cashfree Checkout SDK.');
          return;
        }
        const cashfree = window.Cashfree({
          mode: action.environment === 'production' ? 'production' : 'sandbox',
        });
        const cfResult = await cashfree.checkout({
          paymentSessionId: action.paymentSessionId,
          returnUrl: action.returnUrl,
          redirectTarget: '_modal',
        });
        if (cfResult?.error) {
          setError(
            cfResult.error.message ||
              'Cashfree checkout could not be completed.',
          );
          return;
        }
        if (cfResult?.redirect) {
          return;
        }
        await verifyGatewayPayment(
          data.orderId,
          'cashfree',
          {
            cf_order_id: action.orderId,
            payment_session_id: action.paymentSessionId,
            ...(cfResult?.paymentDetails || {}),
          },
          'Cashfree payment verification failed.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (manualResult) {
    return (
      <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <Receipt className="h-4 w-4 text-primary" />
          Invoice Created: {manualResult.invoiceNumber}
        </div>
        <p className="whitespace-pre-line text-xs text-muted-foreground">
          {manualResult.instructions}
        </p>
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Pending administrator approval
        </div>
      </div>
    );
  }

  if (loadingOptions) {
    return (
      <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading checkout options...
      </div>
    );
  }

  const gateways = options?.gateways || [];
  const formattedPrice = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency || 'USD',
  }).format(price);

  return (
    <form
      onSubmit={handleCheckout}
      className="space-y-4 rounded-xl border border-border bg-muted/20 p-4"
    >
      <div className="flex items-center justify-between text-sm font-medium text-foreground">
        <span>Total Price</span>
        <span>{formattedPrice}</span>
      </div>

      {options?.checkoutSettings.taxRatePercent ? (
        <p className="text-[11px] text-muted-foreground">
          + {options.checkoutSettings.taxRatePercent}% applicable tax calculated
          at checkout
        </p>
      ) : null}

      <div className="space-y-2">
        <Label className="text-xs">Payment Method</Label>
        {gateways.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
            No payment gateways are enabled for this academy yet. You can still
            redeem a 100% coupon code below.
          </p>
        ) : (
          <div className="space-y-2">
            {gateways.map((gw) => (
              <label
                key={gw.provider}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition ${
                  selectedProvider === gw.provider
                    ? 'border-primary bg-primary/5 font-medium'
                    : 'border-border bg-background'
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="paymentProvider"
                    value={gw.provider}
                    checked={selectedProvider === gw.provider}
                    onChange={() => setSelectedProvider(gw.provider)}
                  />
                  {gw.displayLabel}
                </span>
                <span className="text-[11px] uppercase text-muted-foreground">
                  {gw.provider}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label className="flex items-center gap-1.5 text-xs">
          <Tag className="h-3.5 w-3.5" />
          Coupon Code (Optional)
        </Label>
        <Input
          value={couponCode}
          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
          placeholder="ENTER CODE"
        />
      </div>

      {options?.checkoutSettings.collectBillingAddress ? (
        <div className="space-y-2">
          <Label className="text-xs">Billing Address</Label>
          <Input
            required
            value={addressLine1}
            onChange={(e) => setAddressLine1(e.target.value)}
            placeholder="Street address, city, country"
          />
        </div>
      ) : null}

      {options?.checkoutSettings.collectTaxId ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Company name"
          />
          <Input
            value={taxId}
            onChange={(e) => setTaxId(e.target.value)}
            placeholder="VAT / GST / Tax ID"
          />
        </div>
      ) : null}

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={submitting}
        className="w-full"
        size="lg"
        shape={theme.components.buttonVariant}
      >
        {submitting ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Processing...
          </>
        ) : (
          <>
            <CreditCard className="mr-2 h-4 w-4" />
            Complete Checkout
          </>
        )}
      </Button>

      <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
        <Lock className="h-3 w-3" />
        Verified server-side before unlocking course access
      </p>
    </form>
  );
}
