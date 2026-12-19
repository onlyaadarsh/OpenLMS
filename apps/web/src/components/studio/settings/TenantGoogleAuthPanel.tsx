'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  TenantAuthConfigSummary,
  TenantGoogleAuthConfigView,
} from '@openlms/types';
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

export function TenantGoogleAuthPanel({
  tenantSlug,
  customAuthProvidersAllowed = true,
}: {
  tenantSlug: string;
  customAuthProvidersAllowed?: boolean;
}) {
  const [summary, setSummary] = useState<TenantGoogleAuthConfigView | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [allowSignUp, setAllowSignUp] = useState(true);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/auth/tenant-config', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as
        | TenantAuthConfigSummary
        | { message?: string }
        | null;
      if (!res.ok || !data || !('google' in data)) {
        throw new Error(
          extractApiErrorMessage(data, 'Unable to load Google OAuth settings.'),
        );
      }
      setSummary(data.google);
      setEnabled(data.google.configured ? data.google.enabled : true);
      setAllowSignUp(data.google.allowSignUp !== false);
      setClientId(data.google.clientId || '');
      setClientSecret('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Google OAuth settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [tenantSlug]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleCopy = async (value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(value).catch(() => undefined);
      setCopiedUri(value);
      setTimeout(() => setCopiedUri(null), 1600);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/auth/tenant-config/google', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          enabled,
          allowSignUp,
          clientId: clientId.trim(),
          ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.google) {
        throw new Error(
          extractApiErrorMessage(
            data,
            'Unable to save Google OAuth settings.',
          ),
        );
      }
      setSummary(data.google as TenantGoogleAuthConfigView);
      setClientSecret('');
      setNotice(
        'Google Sign-In configuration encrypted and saved for student login.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/auth/tenant-config/google', {
        method: 'DELETE',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(
          extractApiErrorMessage(data, 'Unable to remove Google configuration.'),
        );
      }
      setNotice('Removed custom Google OAuth configuration.');
      await loadConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card id="student-oauth">
      <CardHeader className="flex flex-wrap flex-row items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">
              Student Login with Google (White-Label OAuth)
            </CardTitle>
            {summary?.configured && summary.enabled ? (
              <Badge variant="secondary" className="text-emerald-700 dark:text-emerald-300">
                Active for Learners
              </Badge>
            ) : summary?.configured ? (
              <Badge variant="outline">Disabled</Badge>
            ) : (
              <Badge variant="muted">Not Configured</Badge>
            )}
          </div>
          <CardDescription>
            Connect your own Google Cloud OAuth credentials so students see your
            academy name on the Google consent screen. Staff and admins continue
            signing in with email &amp; password.
          </CardDescription>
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
            {deleting ? 'Removing...' : 'Disconnect'}
          </Button>
        ) : null}
      </CardHeader>

      {loading ? (
        <CardContent>
          <div className="h-28 animate-pulse rounded-lg bg-muted/50" />
        </CardContent>
      ) : (
        <form onSubmit={handleSave}>
          <CardContent className="space-y-4">
            {!customAuthProvidersAllowed ? (
              <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground">
                <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  White-label Google Login is available on paid plans. Upgrade
                  your account plan to enable student Google OAuth.
                </span>
              </div>
            ) : null}

            {error ? (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            ) : null}

            {notice ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {notice}
              </p>
            ) : null}

            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={!customAuthProvidersAllowed}
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                <span>
                  Enable &quot;Continue with Google&quot; on academy login &amp;
                  signup pages
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  disabled={!customAuthProvidersAllowed}
                  checked={allowSignUp}
                  onChange={(e) => setAllowSignUp(e.target.checked)}
                />
                <span>
                  Allow new students to create an account via Google (uncheck to
                  allow existing learners only)
                </span>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="google-client-id">Google Client ID</Label>
                <Input
                  id="google-client-id"
                  required
                  disabled={!customAuthProvidersAllowed}
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="1234567890-abc.apps.googleusercontent.com"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="google-client-secret">
                  Google Client Secret
                </Label>
                <div className="relative">
                  <Input
                    id="google-client-secret"
                    type={showSecret ? 'text' : 'password'}
                    autoComplete="new-password"
                    required={!summary?.hasClientSecret}
                    disabled={!customAuthProvidersAllowed}
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder={
                      summary?.hasClientSecret
                        ? `Saved (${summary.clientSecretPreview || '••••'}) — leave blank to keep`
                        : 'GOCSPX-...'
                    }
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showSecret ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {summary?.callbackUrls?.length ? (
              <div className="space-y-2 rounded-lg border border-border/70 bg-muted/30 p-3.5 text-xs">
                <p className="font-semibold text-foreground">
                  Google Cloud Console Setup (Authorized Redirect URIs)
                </p>
                <p className="text-muted-foreground">
                  Add these exact callback URLs under{' '}
                  <strong>APIs &amp; Services → Credentials → OAuth 2.0 Client</strong>:
                </p>
                <div className="space-y-1.5">
                  {summary.callbackUrls.map((uri) => (
                    <div
                      key={uri}
                      className="flex items-center justify-between gap-2 rounded border border-border/60 bg-background px-2.5 py-1.5"
                    >
                      <code className="truncate font-mono text-[11px] text-foreground">
                        {uri}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopy(uri)}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      >
                        <Copy className="h-3 w-3" />
                        {copiedUri === uri ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>

          <CardFooter className="border-t border-border bg-muted/15 px-6 py-3.5">
            <Button
              type="submit"
              size="sm"
              disabled={!customAuthProvidersAllowed || saving}
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {saving ? 'Encrypting & Saving...' : 'Save Google Login'}
            </Button>
          </CardFooter>
        </form>
      )}
    </Card>
  );
}
