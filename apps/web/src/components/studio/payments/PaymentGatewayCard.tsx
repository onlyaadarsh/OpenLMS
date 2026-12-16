'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FlaskConical,
  KeyRound,
  Link2,
  XCircle,
} from 'lucide-react';
import {
  EpayEncoding,
  EpaySignatureAlgorithm,
  PaymentEnvironment,
  type EpayProtocolConfig,
  type PaymentGatewayDescriptor,
} from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface GatewayFormEntry {
  provider: string;
  displayLabel: string;
  enabled: boolean;
  mode: PaymentEnvironment;
  priority: number;
  supportedCurrenciesText: string;
  credentialsTest: Record<string, string>;
  credentialsLive: Record<string, string>;
  maskedCredentialsTest: Record<string, string>;
  maskedCredentialsLive: Record<string, string>;
  webhookSecret: string;
  hasWebhookSecret: boolean;
  protocolConfig?: Partial<EpayProtocolConfig>;
}

export function PaymentGatewayCard({
  descriptor,
  entry,
  tenantId,
  onChange,
  onTestConnection,
}: {
  descriptor: PaymentGatewayDescriptor;
  entry: GatewayFormEntry;
  tenantId: string;
  onChange: (next: GatewayFormEntry) => void;
  onTestConnection: (
    provider: string,
    mode: PaymentEnvironment,
  ) => Promise<{ ok: boolean; message: string }>;
}) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const isLive = entry.mode === PaymentEnvironment.LIVE;
  const activeCreds = isLive ? entry.credentialsLive : entry.credentialsTest;
  const activeMasked = isLive
    ? entry.maskedCredentialsLive
    : entry.maskedCredentialsTest;

  const updateCredentialField = (key: string, value: string) => {
    if (isLive) {
      onChange({
        ...entry,
        credentialsLive: { ...entry.credentialsLive, [key]: value },
      });
    } else {
      onChange({
        ...entry,
        credentialsTest: { ...entry.credentialsTest, [key]: value },
      });
    }
  };

  const updateEpayProtocol = (
    patch: Partial<EpayProtocolConfig>,
  ) => {
    onChange({
      ...entry,
      protocolConfig: {
        signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA256,
        encoding: EpayEncoding.HEX,
        fieldMapping: {},
        ...(entry.protocolConfig || {}),
        ...patch,
      },
    });
  };

  const updateEpayFieldMapping = (key: string, value: string) => {
    const currentMapping = entry.protocolConfig?.fieldMapping || {};
    updateEpayProtocol({
      fieldMapping: {
        ...currentMapping,
        [key]: value,
      },
    });
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestConnection(descriptor.providerId, entry.mode);
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const webhookPath = `/api/v1/webhooks/payments/${tenantId}/${descriptor.providerId}`;
  const fullWebhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${webhookPath}`
      : webhookPath;

  const handleCopyWebhook = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(fullWebhookUrl).catch(() => undefined);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 1800);
    }
  };

  return (
    <Card className={entry.enabled ? 'border-primary/40 shadow-sm' : undefined}>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">{descriptor.name}</CardTitle>
            <Badge variant={entry.enabled ? 'default' : 'secondary'}>
              {entry.enabled ? 'Enabled' : 'Disabled'}
            </Badge>
            <Badge variant="outline" className="uppercase">
              {entry.mode}
            </Badge>
          </div>
          <CardDescription className="mt-1">
            {descriptor.description}
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={entry.enabled ? 'default' : 'outline'}
            onClick={() => onChange({ ...entry, enabled: !entry.enabled })}
          >
            {entry.enabled ? 'Active' : 'Enable Gateway'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onChange({
                ...entry,
                mode: isLive
                  ? PaymentEnvironment.TEST
                  : PaymentEnvironment.LIVE,
              })
            }
          >
            Switch to {isLive ? 'Test' : 'Live'}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Checkout Display Label</Label>
            <Input
              value={entry.displayLabel}
              onChange={(e) =>
                onChange({ ...entry, displayLabel: e.target.value })
              }
              placeholder={descriptor.name}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Priority Order (0 = first)</Label>
            <Input
              type="number"
              min={0}
              value={entry.priority}
              onChange={(e) =>
                onChange({ ...entry, priority: Number(e.target.value) || 0 })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Supported Currencies (CSV)</Label>
            <Input
              value={entry.supportedCurrenciesText}
              onChange={(e) =>
                onChange({ ...entry, supportedCurrenciesText: e.target.value })
              }
              placeholder={descriptor.defaultCurrencies.join(', ')}
            />
          </div>
        </div>

        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5 text-primary" />
              {isLive ? 'Live Environment' : 'Sandbox / Test'} Credentials
            </p>
            <span className="text-[11px] text-muted-foreground">
              Stored encrypted at rest (AES-256-GCM)
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {descriptor.credentialSchema.map((field) => {
              const savedMask = activeMasked[field.key];
              const currentValue = activeCreds[field.key] ?? '';
              return (
                <div key={field.key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label>
                      {field.label}
                      {field.required ? ' *' : ''}
                    </Label>
                    {savedMask ? (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Saved: {savedMask}
                      </span>
                    ) : null}
                  </div>
                  <Input
                    type={field.type === 'secret' ? 'password' : 'text'}
                    value={currentValue}
                    onChange={(e) =>
                      updateCredentialField(field.key, e.target.value)
                    }
                    placeholder={
                      savedMask
                        ? `Leave blank to keep (${savedMask})`
                        : field.placeholder || ''
                    }
                  />
                  {field.description ? (
                    <p className="text-[11px] text-muted-foreground">
                      {field.description}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {descriptor.providerId === 'epay' ? (
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
              <Link2 className="h-3.5 w-3.5" />
              Standard ePay Hosted Protocol Configuration
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Sandbox Checkout URL</Label>
                <Input
                  value={entry.protocolConfig?.checkoutUrlTest || ''}
                  onChange={(e) =>
                    updateEpayProtocol({
                      checkoutUrlTest: e.target.value || undefined,
                    })
                  }
                  placeholder="https://sandbox.epay-bank.com/checkout"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Live Checkout URL</Label>
                <Input
                  value={entry.protocolConfig?.checkoutUrlLive || ''}
                  onChange={(e) =>
                    updateEpayProtocol({
                      checkoutUrlLive: e.target.value || undefined,
                    })
                  }
                  placeholder="https://pay.epay-bank.com/checkout"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status Inquiry URL (Optional)</Label>
                <Input
                  value={entry.protocolConfig?.statusQueryUrl || ''}
                  onChange={(e) =>
                    updateEpayProtocol({
                      statusQueryUrl: e.target.value || undefined,
                    })
                  }
                  placeholder="https://pay.epay-bank.com/api/status"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Signature Algorithm</Label>
                  <Select
                    value={
                      entry.protocolConfig?.signatureAlgorithm ||
                      EpaySignatureAlgorithm.HMAC_SHA256
                    }
                    onValueChange={(value) =>
                      updateEpayProtocol({
                        signatureAlgorithm: value as EpaySignatureAlgorithm,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Algorithm" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(EpaySignatureAlgorithm).map((alg) => (
                        <SelectItem key={alg} value={alg}>
                          {alg}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Digest Encoding</Label>
                  <Select
                    value={entry.protocolConfig?.encoding || EpayEncoding.HEX}
                    onValueChange={(value) =>
                      updateEpayProtocol({
                        encoding: value as EpayEncoding,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Encoding" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={EpayEncoding.HEX}>hex</SelectItem>
                      <SelectItem value={EpayEncoding.BASE64}>base64</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Order ID Field</Label>
                <Input
                  value={entry.protocolConfig?.fieldMapping?.orderIdField || ''}
                  onChange={(e) =>
                    updateEpayFieldMapping('orderIdField', e.target.value)
                  }
                  placeholder="orderId"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Signature Field</Label>
                <Input
                  value={
                    entry.protocolConfig?.fieldMapping?.signatureField || ''
                  }
                  onChange={(e) =>
                    updateEpayFieldMapping('signatureField', e.target.value)
                  }
                  placeholder="signature"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Success Status Values (CSV)</Label>
                <Input
                  value={
                    entry.protocolConfig?.fieldMapping?.successValues || ''
                  }
                  onChange={(e) =>
                    updateEpayFieldMapping('successValues', e.target.value)
                  }
                  placeholder="PAID,SUCCESS,00,200"
                />
              </div>
            </div>
          </div>
        ) : null}

        {descriptor.supportsWebhooks ? (
          <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label>Webhook / Callback Signing Secret</Label>
                {entry.hasWebhookSecret ? (
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Saved
                  </span>
                ) : null}
              </div>
              <Input
                type="password"
                value={entry.webhookSecret}
                onChange={(e) =>
                  onChange({ ...entry, webhookSecret: e.target.value })
                }
                placeholder={
                  entry.hasWebhookSecret
                    ? 'Leave blank to keep saved secret'
                    : descriptor.providerId === 'cashfree'
                      ? 'Optional override (defaults to Client Secret)'
                      : 'whsec_... or bank IPN secret'
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Tenant Webhook / IPN Endpoint</Label>
              <div className="flex items-center gap-2">
                <Input readOnly value={fullWebhookUrl} className="font-mono text-xs" />
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={handleCopyWebhook}
                  title="Copy webhook URL"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              {copiedWebhook ? (
                <p className="text-[11px] text-primary">Copied to clipboard</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={testing}
            onClick={handleTest}
          >
            <FlaskConical className="mr-1.5 h-3.5 w-3.5" />
            {testing ? 'Testing...' : `Test ${entry.mode} connection`}
          </Button>

          {testResult ? (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                testResult.ok ? 'text-emerald-600' : 'text-destructive'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              {testResult.message}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              Save changes before testing new credentials.
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
