'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Save, SlidersHorizontal } from 'lucide-react';
import {
  PaymentEnvironment,
  PaymentRoutingMode,
  type CheckoutSettings,
  type PaymentGatewayDescriptor,
} from '@openlms/types';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

function buildEntryState(
  descriptor: PaymentGatewayDescriptor,
  saved?: Record<string, any>,
): GatewayFormEntry {
  return {
    provider: descriptor.providerId,
    displayLabel: saved?.displayLabel || descriptor.name,
    enabled: Boolean(saved?.enabled),
    mode:
      (saved?.mode as PaymentEnvironment) || PaymentEnvironment.TEST,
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

export default function StudioPaymentsPage() {
  const { tenant } = useTenantContext();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [descriptors, setDescriptors] = useState<PaymentGatewayDescriptor[]>([]);
  const [routingMode, setRoutingMode] = useState<PaymentRoutingMode>(
    PaymentRoutingMode.LEARNER_CHOICE,
  );
  const [defaultCurrency, setDefaultCurrency] = useState('USD');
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const [configRes, couponsRes, ordersRes] = await Promise.all([
        fetch('/api/v1/payments/config', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
        fetch('/api/v1/payments/coupons', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
        fetch('/api/v1/payments/orders', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
      ]);

      const configData = await configRes.json().catch(() => null);
      if (!configRes.ok || !configData) {
        throw new Error(configData?.message || 'Unable to load payment settings.');
      }

      const listDescriptors: PaymentGatewayDescriptor[] =
        configData.descriptors || [];
      setDescriptors(listDescriptors);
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

      if (couponsRes.ok) {
        const couponData = await couponsRes.json().catch(() => []);
        setCoupons(Array.isArray(couponData) ? couponData : []);
      }

      if (ordersRes.ok) {
        const orderData = await ordersRes.json().catch(() => []);
        setOrders(Array.isArray(orderData) ? orderData : []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load payments data.',
      );
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
        setError(data.message || 'Failed to save payment gateway settings.');
        return;
      }

      setStatusMessage(
        'Payment gateways & routing rules saved with AES-256-GCM encryption.',
      );
      await loadAll();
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
            <CreditCard className="h-6 w-6 text-primary" />
            Multi-Gateway Payments &amp; Billing
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure standard ePay protocol endpoints, Stripe, Razorpay,
            PayPal, manual invoices, tax, and promotional coupons.
          </p>
        </div>

        <Button onClick={handleSaveConfig} disabled={loading || saving}>
          <Save className="mr-2 h-4 w-4" />
          {saving ? 'Saving...' : 'Save Payment Settings'}
        </Button>
      </div>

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

      <Tabs defaultValue="gateways">
        <TabsList>
          <TabsTrigger value="gateways">Gateways &amp; Routing</TabsTrigger>
          <TabsTrigger value="coupons">Coupons ({coupons.length})</TabsTrigger>
          <TabsTrigger value="orders">
            Orders &amp; Approvals ({orders.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="gateways" className="space-y-6 pt-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <SlidersHorizontal className="h-4 w-4 text-primary" />
                Routing Rules &amp; Checkout Options
              </CardTitle>
              <CardDescription>
                Choose how enabled gateways are presented or automatically
                selected at checkout.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Routing Mode</Label>
                  <select
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={routingMode}
                    onChange={(e) =>
                      setRoutingMode(e.target.value as PaymentRoutingMode)
                    }
                  >
                    <option value={PaymentRoutingMode.LEARNER_CHOICE}>
                      Learner Choice (Show all enabled gateways)
                    </option>
                    <option value={PaymentRoutingMode.CURRENCY_ROUTE}>
                      Currency Route (Auto-match course currency)
                    </option>
                    <option value={PaymentRoutingMode.PRIORITY_FALLBACK}>
                      Priority Fallback (Pick primary priority)
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label>Default Currency</Label>
                  <Input
                    maxLength={3}
                    value={defaultCurrency}
                    onChange={(e) =>
                      setDefaultCurrency(e.target.value.toUpperCase())
                    }
                    placeholder="USD"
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

          {loading ? (
            <div className="h-48 animate-pulse rounded-xl border border-border bg-muted/40" />
          ) : (
            <div className="space-y-5">
              {descriptors.map((descriptor) => {
                const entry =
                  gatewayForms[descriptor.providerId] ||
                  buildEntryState(descriptor);
                return (
                  <PaymentGatewayCard
                    key={descriptor.providerId}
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
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="coupons" className="pt-3">
          <CouponsPanel
            tenantSlug={tenant.slug}
            coupons={coupons}
            defaultCurrency={defaultCurrency}
            onReload={loadAll}
          />
        </TabsContent>

        <TabsContent value="orders" className="pt-3">
          <OrdersPanel
            tenantSlug={tenant.slug}
            orders={orders}
            onReload={loadAll}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
