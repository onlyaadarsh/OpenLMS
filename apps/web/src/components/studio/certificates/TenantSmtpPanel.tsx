'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  MailCheck,
  Save,
  Send,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { TenantSmtpConfigSummary } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
} from '@/lib/client/tenant-client';
import { getSaasPricingUrl } from '@/lib/client/tenant-usage';

interface SmtpPreset {
  id: string;
  label: string;
  host: string;
  port: number;
  secure: boolean;
  usernameHint?: string;
}

const SMTP_PRESETS: SmtpPreset[] = [
  {
    id: 'resend',
    label: 'Resend',
    host: 'smtp.resend.com',
    port: 465,
    secure: true,
    usernameHint: 'resend',
  },
  {
    id: 'ses',
    label: 'AWS SES',
    host: 'email-smtp.ap-south-1.amazonaws.com',
    port: 587,
    secure: false,
  },
  {
    id: 'postmark',
    label: 'Postmark',
    host: 'smtp.postmarkapp.com',
    port: 587,
    secure: false,
  },
  {
    id: 'brevo',
    label: 'Brevo',
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
  },
  {
    id: 'google',
    label: 'Google Workspace',
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
  },
];

export function TenantSmtpPanel({
  tenantSlug,
  tenantId,
  brandName,
  whiteLabelSmtpAllowed = true,
}: {
  tenantSlug: string;
  tenantId?: string;
  brandName?: string;
  whiteLabelSmtpAllowed?: boolean;
}) {
  const [summary, setSummary] = useState<TenantSmtpConfigSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(true);
  const [fromName, setFromName] = useState(brandName || '');
  const [fromEmail, setFromEmail] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [testToEmail, setTestToEmail] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/notifications/smtp', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as
        | TenantSmtpConfigSummary
        | { message?: string }
        | null;
      if (!res.ok || !data || !('smtpPort' in data)) {
        throw new Error(
          extractApiErrorMessage(data, 'Unable to load SMTP settings.'),
        );
      }
      setSummary(data);
      setEnabled(data.configured ? data.enabled : true);
      setFromName(data.fromName || brandName || '');
      setFromEmail(data.fromEmail || '');
      setReplyToEmail(data.replyToEmail || '');
      setSmtpHost(data.smtpHost || '');
      setSmtpPort(String(data.smtpPort || 587));
      setSmtpSecure(Boolean(data.smtpSecure));
      setSmtpUsername(data.smtpUsername || '');
      setSmtpPassword('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load SMTP settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [brandName, tenantSlug]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const applyPreset = (preset: SmtpPreset) => {
    setSmtpHost(preset.host);
    setSmtpPort(String(preset.port));
    setSmtpSecure(preset.secure);
    if (preset.usernameHint && !smtpUsername) {
      setSmtpUsername(preset.usernameHint);
    }
    setNotice(`Applied ${preset.label} preset (${preset.host}:${preset.port}).`);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/notifications/smtp', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          enabled,
          smtpHost: smtpHost.trim(),
          smtpPort: Number(smtpPort || 587),
          smtpSecure,
          smtpUsername: smtpUsername.trim(),
          ...(smtpPassword.trim() ? { smtpPassword: smtpPassword.trim() } : {}),
          fromName: fromName.trim() || brandName || 'Academy',
          fromEmail: fromEmail.trim(),
          replyToEmail: replyToEmail.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          extractApiErrorMessage(data, 'Unable to save SMTP configuration.'),
        );
      }
      setSummary(data as TenantSmtpConfigSummary);
      setSmtpPassword('');
      setNotice(
        'SMTP configuration encrypted and saved. Click Verify & Send Test Email to confirm delivery.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save config.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/notifications/smtp/verify', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          ...(testToEmail.trim() ? { toEmail: testToEmail.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          extractApiErrorMessage(data, 'SMTP verification failed.'),
        );
      }
      setNotice(data?.message || 'SMTP verified successfully.');
      await loadConfig();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'SMTP verification failed.',
      );
      await loadConfig();
    } finally {
      setVerifying(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/notifications/smtp', {
        method: 'DELETE',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(
          extractApiErrorMessage(data, 'Unable to remove SMTP settings.'),
        );
      }
      setNotice(
        'Custom SMTP removed. Outbound emails now use the default relay.',
      );
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            <div className="h-5 w-48 rounded bg-muted" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-10 rounded bg-muted" />
              <div className="h-10 rounded bg-muted" />
              <div className="h-10 rounded bg-muted" />
              <div className="h-10 rounded bg-muted" />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {!whiteLabelSmtpAllowed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <div>
              <p className="font-semibold text-foreground">
                Available on Starter and higher plans
              </p>
              <p className="text-xs text-muted-foreground">
                Upgrade your plan to configure custom SMTP and send academy
                emails from your own domain.
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="default">
            <a
              href={getSaasPricingUrl(tenantId)}
              target="_blank"
              rel="noreferrer"
            >
              Upgrade Plan
              <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
            </a>
          </Button>
        </div>
      ) : null}

      {/* Status Banner */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                summary?.configured && summary.enabled
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-primary/10 text-primary'
              }`}
            >
              <MailCheck className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-foreground">
                  {summary?.configured && summary.enabled
                    ? 'White-Label Custom SMTP Active'
                    : summary?.configured
                      ? 'Custom SMTP Saved (Currently Disabled)'
                      : 'Using Platform Default Relay'}
                </p>
                {summary?.lastTestStatus === 'verified' ? (
                  <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Verified
                  </Badge>
                ) : summary?.lastTestStatus === 'failed' ? (
                  <Badge
                    variant="outline"
                    className="gap-1 border-destructive/40 bg-destructive/10 text-destructive"
                  >
                    <AlertCircle className="h-3 w-3" /> Verification Failed
                  </Badge>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {summary?.configured && summary.enabled
                  ? `Students receive purchase receipts, certificates, and password resets directly from ${summary.fromName} <${summary.fromEmail}>.`
                  : 'Configure your own domain SMTP server (Resend, AWS SES, Postmark, Brevo, or Google Workspace) so learners never see the platform domain in From / mailed-by headers.'}
              </p>
              {summary?.lastTestError && summary.lastTestStatus === 'failed' ? (
                <p className="text-xs text-destructive">
                  Last error: {summary.lastTestError}
                </p>
              ) : null}
            </div>
          </div>

          {summary?.configured ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={handleDelete}
              className="text-destructive hover:text-destructive"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              {deleting ? 'Removing...' : 'Disconnect SMTP'}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {error ? (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      <fieldset
        disabled={!whiteLabelSmtpAllowed}
        className={
          !whiteLabelSmtpAllowed
            ? 'min-w-0 opacity-60 pointer-events-none select-none'
            : 'min-w-0'
        }
      >
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form onSubmit={handleSave}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Server className="h-4 w-4 text-primary" />
                Custom SMTP Credentials
              </CardTitle>
              <CardDescription>
                Credentials are encrypted at rest with AES-256-GCM and scoped strictly to this academy.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Quick-fill provider presets */}
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">
                  Quick Provider Presets
                </Label>
                <div className="flex flex-wrap gap-2">
                  {SMTP_PRESETS.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => applyPreset(preset)}
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Use custom SMTP for outbound academy emails
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Turn off temporarily to fall back to the default relay without losing credentials.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-from-name">Sender Display Name</Label>
                  <Input
                    id="smtp-from-name"
                    required
                    value={fromName}
                    onChange={(e) => setFromName(e.target.value)}
                    placeholder="TheCoder Academy"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-from-email">Sender Email (From)</Label>
                  <Input
                    id="smtp-from-email"
                    type="email"
                    required
                    value={fromEmail}
                    onChange={(e) => setFromEmail(e.target.value)}
                    placeholder="hello@thecoder.in"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="smtp-reply-to">Reply-To Email (Optional)</Label>
                <Input
                  id="smtp-reply-to"
                  type="email"
                  value={replyToEmail}
                  onChange={(e) => setReplyToEmail(e.target.value)}
                  placeholder="support@thecoder.in"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="smtp-host">SMTP Host</Label>
                  <Input
                    id="smtp-host"
                    required
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.resend.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-port">Port</Label>
                  <Input
                    id="smtp-port"
                    type="number"
                    min={1}
                    max={65535}
                    required
                    value={smtpPort}
                    onChange={(e) => {
                      setSmtpPort(e.target.value);
                      if (e.target.value === '465') {
                        setSmtpSecure(true);
                      } else if (e.target.value === '587') {
                        setSmtpSecure(false);
                      }
                    }}
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-border accent-primary"
                />
                <span>Use implicit SSL/TLS (typically port 465; port 587 uses STARTTLS)</span>
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-username">SMTP Username</Label>
                  <Input
                    id="smtp-username"
                    required
                    autoComplete="off"
                    value={smtpUsername}
                    onChange={(e) => setSmtpUsername(e.target.value)}
                    placeholder="resend"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="smtp-password">SMTP Password / API Key</Label>
                  <div className="relative">
                    <Input
                      id="smtp-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required={!summary?.hasPassword}
                      value={smtpPassword}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                      placeholder={
                        summary?.hasPassword
                          ? `Saved (${summary.passwordPreview || '••••'}) — leave blank to keep`
                          : 're_live_... or app password'
                      }
                      className="pr-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </CardContent>

            <CardFooter className="border-t border-border bg-muted/20 px-6 py-4">
              <Button type="submit" disabled={saving}>
                <Save className="mr-2 h-4 w-4" />
                {saving ? 'Encrypting & Saving...' : 'Save SMTP Settings'}
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Verify & Deliverability Guidance */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Send className="h-4 w-4 text-primary" />
                Verify &amp; Test Delivery
              </CardTitle>
              <CardDescription>
                Checks SMTP authentication and dispatches a live test email using your saved credentials.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="smtp-test-recipient" className="text-xs">
                  Test Recipient Email (optional)
                </Label>
                <Input
                  id="smtp-test-recipient"
                  type="email"
                  value={testToEmail}
                  onChange={(e) => setTestToEmail(e.target.value)}
                  placeholder="Defaults to your login email"
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={verifying || !summary?.configured}
                onClick={handleVerify}
              >
                {verifying
                  ? 'Verifying Handshake...'
                  : 'Verify & Send Test Email'}
              </Button>
              {summary?.lastVerifiedAt ? (
                <p className="text-[11px] text-muted-foreground">
                  Last checked:{' '}
                  {new Date(summary.lastVerifiedAt).toLocaleString()}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="border-primary/20 bg-primary/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4 text-primary" />
                DNS Setup for Clean Gmail Headers
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <p>
                To ensure Gmail shows your domain under <strong>from</strong>,{' '}
                <strong>mailed-by</strong>, and <strong>signed-by</strong>{' '}
                instead of a platform relay:
              </p>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  Verify your domain (e.g. <code>thecoder.in</code>) inside your
                  email provider (Resend, AWS SES, Postmark, or Brevo).
                </li>
                <li>
                  Publish the <strong>SPF</strong> and <strong>DKIM</strong>{' '}
                  DNS records your provider gives you.
                </li>
                <li>
                  Set <strong>From Email</strong> above to an address on that
                  verified domain (e.g. <code>hello@thecoder.in</code>).
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
      </fieldset>
    </div>
  );
}
