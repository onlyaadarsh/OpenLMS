'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  CreditCard,
  Lock,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import {
  PaymentEnvironment,
  PaymentRoutingMode,
  type CheckoutSettings,
  type PaymentGatewayDescriptor,
} from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CurrencySelect } from '@/components/ui/currency-select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  CouponsPanel,
  type StudioCouponItem,
} from '@/components/studio/payments/CouponsPanel';
import {
  OrdersPanel,
  type StudioOrderItem,
} from '@/components/studio/payments/OrdersPanel';
import {
  PaymentGatewayCard,
  type GatewayFormEntry,
} from '@/components/studio/payments/PaymentGatewayCard';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';
import {
  getSaasPricingUrl,
  useTenantUsage,
} from '@/lib/client/tenant-usage';

function buildEntryState(
  descriptor: PaymentGatewayDescriptor,
  saved?: Record<string, any>,
): GatewayFormEntry {
  return {
    provider: descriptor.providerId,
    displayLabel: saved?.displayLabel || descriptor.name,
    enabled: Boolean(saved?.enabled),
    mode: (saved?.mode as PaymentEnvironment) || PaymentEnvironment.TEST,
    priority: typeof saved?.priority === 'number' ? saved.priority : 0,
    supportedCurrenciesText: Array.isArray(saved?.supportedCurrencies)
      ? saved.supportedCurrencies.join(', ')
      : descriptor.defaultCurrencies.join(', '),
    credentialsTest: {},
    credentialsLive: {},
    maskedCredentialsTest: saved?.maskedCredentialsTest || {},
    maskedCredentialsLive: saved?.maskedCredentialsLive || {},
    webhookSecret: '',
    hasWebhookSecret: Boolean(saved?.hasWebhookSecret),
    protocolConfig: saved?.protocolConfig,
  };
}

export type PaymentWorkspaceTab = 'gateways' | 'routing' | 'coupons' | 'orders';

const VIEW_META: Record<
  PaymentWorkspaceTab,
  {
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  gateways: {
    title: 'Gateways',
    description:
      'Configure API keys, test/live modes, and webhook secrets for Stripe, Razorpay, PayPal, Cashfree, ePay, or manual bank invoices.',
    icon: CreditCard,
  },
  routing: {
    title: 'Routing',
    description:
      'Set gateway routing strategy, default billing currency, tax rates, invoice prefix, and checkout fields.',
    icon: SlidersHorizontal,
  },
  coupons: {
    title: 'Coupons',
    description:
      'Create promotional percentage or fixed-amount coupon codes for course checkouts.',
    icon: Tag,
  },
  orders: {
    title: 'Orders',
    description:
      'Inspect learner checkout transactions and approve or decline manual invoice payments.',
    icon: ShieldCheck,
  },
};

export function PaymentsWorkspace({
  initialTab = 'gateways',
}: {
  initialTab?: PaymentWorkspaceTab;
}) {
  const { tenant } = useTenantContext();
  const { paymentGatewaysAllowed } = useTenantUsage(tenant.slug);
  const isPaymentConfigLocked =
    (initialTab === 'gateways' || initialTab === 'routing') &&
    !paymentGatewaysAllowed;

  const [selectedGatewayTab, setSelectedGatewayTab] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [descriptors, setDescriptors] = useState<PaymentGatewayDescriptor[]>(
    [],
  );
  const [routingMode, setRoutingMode] = useState<PaymentRoutingMode>(
    PaymentRoutingMode.LEARNER_CHOICE,
  );
  const [defaultCurrency, setDefaultCurrency] = useState(
    tenant.settings.defaultCurrency || 'USD',
  );
  const [checkoutSettings, setCheckoutSettings] = useState<CheckoutSettings>({
    collectBillingAddress: false,
    collectTaxId: false,
    customConsentText: '',
    invoicePrefix: 'INV',
    taxRatePercent: 0,
  });
  const [gatewayForms, setGatewayForms] = useState<
    Record<string, GatewayFormEntry>
  >({});

  const [coupons, setCoupons] = useState<StudioCouponItem[]>([]);
  const [orders, setOrders] = useState<StudioOrderItem[]>([]);

  const loadViewData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = buildTenantClientHeaders(tenant.slug);

      if (initialTab === 'gateways' || initialTab === 'routing') {
        const configRes = await fetch('/api/v1/payments/config', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        });
        const configData = await configRes.json().catch(() => null);
        if (!configRes.ok || !configData) {
          throw new Error(
            configData?.message || 'Unable to load payment configuration.',
          );
        }

        const listDescriptors: PaymentGatewayDescriptor[] =
          configData.descriptors || [];
        setDescriptors(listDescriptors);
        if (listDescriptors.length > 0) {
          setSelectedGatewayTab((prev) =>
            prev && listDescriptors.some((d) => d.providerId === prev)
              ? prev
              : listDescriptors[0].providerId,
          );
        }

        setRoutingMode(
          configData.routingMode || PaymentRoutingMode.LEARNER_CHOICE,
        );
        setDefaultCurrency(configData.defaultCurrency || 'USD');
        setCheckoutSettings({
          collectBillingAddress: false,
          collectTaxId: false,
          invoicePrefix: 'INV',
          taxRatePercent: 0,
          ...(configData.checkoutSettings || {}),
        });

        const savedMap = new Map<string, Record<string, any>>(
          (configData.gateways || []).map((g: any) => [
            String(g.provider).toLowerCase(),
            g,
          ]),
        );

        const nextForms: Record<string, GatewayFormEntry> = {};
        for (const desc of listDescriptors) {
          nextForms[desc.providerId] = buildEntryState(
            desc,
            savedMap.get(desc.providerId.toLowerCase()),
          );
        }
        setGatewayForms(nextForms);
      } else if (initialTab === 'coupons') {
        const [couponsRes, configRes] = await Promise.all([
          fetch('/api/v1/payments/coupons', {
            credentials: 'include',
            headers,
            cache: 'no-store',
          }),
          fetch('/api/v1/payments/config', {
            credentials: 'include',
            headers,
            cache: 'no-store',
          }),
        ]);
        if (!couponsRes.ok) {
          const err = await couponsRes.json().catch(() => null);
          throw new Error(err?.message || 'Unable to load coupons.');
        }
        const couponData = await couponsRes.json().catch(() => []);
        setCoupons(Array.isArray(couponData) ? couponData : []);
        if (configRes.ok) {
          const cfg = await configRes.json().catch(() => null);
          if (cfg?.defaultCurrency) setDefaultCurrency(cfg.defaultCurrency);
        }
      } else {
        const ordersRes = await fetch('/api/v1/payments/orders', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        });
        if (!ordersRes.ok) {
          const err = await ordersRes.json().catch(() => null);
          throw new Error(err?.message || 'Unable to load orders.');
        }
        const orderData = await ordersRes.json().catch(() => []);
        setOrders(Array.isArray(orderData) ? orderData : []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load billing data.',
      );
    } finally {
      setLoading(false);
    }
  }, [initialTab, tenant.slug]);

  useEffect(() => {
    loadViewData();
  }, [loadViewData]);

  const handleSaveConfig = async () => {
    setSaving(true);
    setError(null);
    setStatusMessage(null);

    try {
      const gatewaysPayload = descriptors.map((desc) => {
        const form = gatewayForms[desc.providerId] || buildEntryState(desc);
        const currencies = form.supportedCurrenciesText
          .split(',')
          .map((c) => c.trim().toUpperCase())
          .filter((c) => c.length === 3);

        const includeEpayProtocol =
          desc.providerId === 'epay' &&
          (form.enabled ||
            Boolean(form.protocolConfig?.checkoutUrlTest) ||
            Boolean(form.protocolConfig?.checkoutUrlLive));

        return {
          provider: desc.providerId,
          displayLabel: form.displayLabel.trim() || desc.name,
          enabled: form.enabled,
          mode: form.mode,
          priority: Number(form.priority) || 0,
          supportedCurrencies:
            currencies.length > 0 ? currencies : desc.defaultCurrencies,
          credentialsTest: form.credentialsTest,
          credentialsLive: form.credentialsLive,
          webhookSecret: form.webhookSecret || undefined,
          protocolConfig: includeEpayProtocol ? form.protocolConfig : undefined,
        };
      });

      const res = await fetch('/api/v1/payments/config', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          routingMode,
          defaultCurrency: defaultCurrency.trim().toUpperCase() || 'USD',
          checkoutSettings: {
            ...checkoutSettings,
            taxRatePercent: Number(checkoutSettings.taxRatePercent) || 0,
          },
          gateways: gatewaysPayload,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Failed to save payment configuration.');
        return;
      }

      setStatusMessage(
        initialTab === 'routing'
          ? 'Routing rules and checkout preferences saved.'
          : 'Gateway settings saved with AES-256-GCM encryption.',
      );
      await loadViewData();
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (
    provider: string,
    mode: PaymentEnvironment,
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await fetch('/api/v1/payments/config/test', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...buildTenantClientHeaders(tenant.slug),
      },
      body: JSON.stringify({ provider, mode }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        message: data.message || 'Gateway connection check failed.',
      };
    }
    return data;
  };

  const meta = VIEW_META[initialTab];
  const HeaderIcon = meta.icon;
  const activeGatewayTab =
    selectedGatewayTab || descriptors[0]?.providerId || '';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
            <HeaderIcon className="h-6 w-6 text-primary" />
            {meta.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {meta.description}
          </p>
        </div>

        {initialTab === 'gateways' || initialTab === 'routing' ? (
          <Button
            onClick={handleSaveConfig}
            disabled={loading || saving || isPaymentConfigLocked}
          >
            <Save className="mr-2 h-4 w-4" />
            {saving
              ? 'Saving...'
              : initialTab === 'routing'
                ? 'Save Routing Rules'
                : 'Save Gateways'}
          </Button>
        ) : null}
      </div>

      {isPaymentConfigLocked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <div>
              <p className="font-semibold text-foreground">
                Available on Starter and higher plans
              </p>
              <p className="text-xs text-muted-foreground">
                Upgrade your plan to configure payment gateways, routing rules,
                and accept course payments from learners.
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="default">
            <a
              href={getSaasPricingUrl(tenant.tenantId)}
              target="_blank"
              rel="noreferrer"
            >
              Upgrade Plan
              <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
            </a>
          </Button>
        </div>
      ) : null}

      {error ? (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {statusMessage ? (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      ) : null}

      {loading ? (
        <StudioPageSkeleton
          variant={
            initialTab === 'gateways'
              ? 'tabs'
              : initialTab === 'routing'
                ? 'form'
                : 'table'
          }
        />
      ) : initialTab === 'gateways' ? (
        <fieldset
          disabled={isPaymentConfigLocked}
          className={
            isPaymentConfigLocked
              ? 'min-w-0 space-y-4 opacity-60 pointer-events-none select-none'
              : 'min-w-0'
          }
        >
        <Tabs
          value={activeGatewayTab}
          onValueChange={setSelectedGatewayTab}
        >
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1">
            {descriptors.map((desc) => {
              const isEnabled = Boolean(gatewayForms[desc.providerId]?.enabled);
              return (
                <TabsTrigger
                  key={desc.providerId}
                  value={desc.providerId}
                  className="flex items-center gap-1.5"
                >
                  <span>{desc.name}</span>
                  {isEnabled ? (
                    <Badge
                      variant="secondary"
                      className="px-1.5 py-0 text-[10px]"
                    >
                      On
                    </Badge>
                  ) : null}
                </TabsTrigger>
              );
            })}
          </TabsList>

          {descriptors.map((descriptor) => {
            const entry =
              gatewayForms[descriptor.providerId] || buildEntryState(descriptor);
            return (
              <TabsContent
                key={descriptor.providerId}
                value={descriptor.providerId}
                className="pt-3"
              >
                <PaymentGatewayCard
                  descriptor={descriptor}
                  entry={entry}
                  tenantId={tenant.tenantId}
                  onChange={(updated) =>
                    setGatewayForms((prev) => ({
                      ...prev,
                      [descriptor.providerId]: updated,
                    }))
                  }
                  onTestConnection={handleTestConnection}
                />
              </TabsContent>
            );
          })}
        </Tabs>
        </fieldset>
      ) : initialTab === 'routing' ? (
        <fieldset
          disabled={isPaymentConfigLocked}
          className={
            isPaymentConfigLocked
              ? 'min-w-0 opacity-60 pointer-events-none select-none'
              : 'min-w-0'
          }
        >
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Routing Rules &amp; Checkout Options
            </CardTitle>
            <CardDescription>
              Choose how enabled gateways are presented or automatically selected
              at checkout.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Routing Mode</Label>
                <Select
                  value={routingMode}
                  onValueChange={(value) =>
                    setRoutingMode(value as PaymentRoutingMode)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Routing mode" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={PaymentRoutingMode.LEARNER_CHOICE}>
                      Learner Choice (Show all enabled gateways)
                    </SelectItem>
                    <SelectItem value={PaymentRoutingMode.CURRENCY_ROUTE}>
                      Currency Route (Auto-match course currency)
                    </SelectItem>
                    <SelectItem value={PaymentRoutingMode.PRIORITY_FALLBACK}>
                      Priority Fallback (Pick primary priority)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="routing-default-currency">
                  Default Currency
                </Label>
                <CurrencySelect
                  id="routing-default-currency"
                  value={defaultCurrency}
                  onValueChange={setDefaultCurrency}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Tax / VAT Rate (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={50}
                  step="0.1"
                  value={checkoutSettings.taxRatePercent}
                  onChange={(e) =>
                    setCheckoutSettings({
                      ...checkoutSettings,
                      taxRatePercent: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Invoice Prefix</Label>
                <Input
                  value={checkoutSettings.invoicePrefix}
                  onChange={(e) =>
                    setCheckoutSettings({
                      ...checkoutSettings,
                      invoicePrefix: e.target.value,
                    })
                  }
                />
              </div>
              <label className="flex items-center gap-2 pt-6 text-sm">
                <input
                  type="checkbox"
                  checked={checkoutSettings.collectBillingAddress}
                  onChange={(e) =>
                    setCheckoutSettings({
                      ...checkoutSettings,
                      collectBillingAddress: e.target.checked,
                    })
                  }
                />
                Collect Billing Address
              </label>
              <label className="flex items-center gap-2 pt-6 text-sm">
                <input
                  type="checkbox"
                  checked={checkoutSettings.collectTaxId}
                  onChange={(e) =>
                    setCheckoutSettings({
                      ...checkoutSettings,
                      collectTaxId: e.target.checked,
                    })
                  }
                />
                Collect Tax / GST / VAT ID
              </label>
            </div>
          </CardContent>
        </Card>
        </fieldset>
      ) : initialTab === 'coupons' ? (
        <CouponsPanel
          tenantSlug={tenant.slug}
          coupons={coupons}
          defaultCurrency={defaultCurrency}
          onReload={loadViewData}
        />
      ) : (
        <OrdersPanel
          tenantSlug={tenant.slug}
          orders={orders}
          onReload={loadViewData}
        />
      )}
    </div>
  );
}
