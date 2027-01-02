'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, Mail, Palette, Save, Server } from 'lucide-react';
import type { EmailThemeConfig, ThemeConfig } from '@openlms/types';
import { Button } from '@/components/ui/button';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { EmailDesignerPanel } from '@/components/studio/certificates/EmailDesignerPanel';
import { TenantSmtpPanel } from '@/components/studio/certificates/TenantSmtpPanel';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';
import { useTenantUsage } from '@/lib/client/tenant-usage';

export default function StudioEmailsPage() {
  const { tenant } = useTenantContext();
  const { whiteLabelSmtpAllowed } = useTenantUsage(tenant.slug);

  const [draftTheme, setDraftTheme] = useState<ThemeConfig | null>(null);
  const [emailTheme, setEmailTheme] = useState<EmailThemeConfig>({});
  const [activeTab, setActiveTab] = useState<'branding' | 'smtp'>('branding');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadEmailConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const res = await fetch('/api/v1/themes/draft', {
        credentials: 'include',
        headers,
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.theme) {
        throw new Error(data?.message || 'Unable to load email branding.');
      }
      const loadedTheme = data.theme as ThemeConfig;
      setDraftTheme(loadedTheme);
      setEmailTheme(loadedTheme.emailTheme || {});
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load email studio.',
      );
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadEmailConfig();
  }, [loadEmailConfig]);

  const handleSaveAndPublish = async () => {
    if (!draftTheme) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);

    try {
      const headers = {
        'Content-Type': 'application/json',
        ...buildTenantClientHeaders(tenant.slug),
      };

      const saveRes = await fetch('/api/v1/themes/draft', {
        method: 'PUT',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          ...draftTheme,
          emailTheme,
        }),
      });
      if (!saveRes.ok) {
        const data = await saveRes.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to save email branding.');
      }

      const pubRes = await fetch('/api/v1/themes/publish', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ autoFixContrast: true }),
      });
      if (!pubRes.ok) {
        const data = await pubRes.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to publish email updates.');
      }

      setStatusMessage('Email branding saved and published.');
      await loadEmailConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
            <Mail className="h-6 w-6 text-primary" />
            Transactional Emails &amp; Logs
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Brand welcome, receipt, password reset, and certificate emails and
            inspect delivery logs.
          </p>
        </div>

        {activeTab === 'branding' ? (
          <Button
            onClick={handleSaveAndPublish}
            disabled={loading || saving || !draftTheme}
          >
            <Save className="mr-2 h-4 w-4" />
            {saving ? 'Publishing...' : 'Save & Publish Email Branding'}
          </Button>
        ) : null}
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
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {statusMessage}
        </div>
      ) : null}

      {loading || !draftTheme ? (
        <StudioPageSkeleton variant="tabs" />
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v === 'smtp' ? 'smtp' : 'branding')}
          className="space-y-6"
        >
          <TabsList>
            <TabsTrigger value="branding" className="gap-1.5">
              <Palette className="h-3.5 w-3.5" />
              Templates &amp; Logs
            </TabsTrigger>
            <TabsTrigger value="smtp" className="gap-1.5">
              <Server className="h-3.5 w-3.5" />
              White-Label SMTP
              {!whiteLabelSmtpAllowed ? (
                <Lock className="ml-0.5 h-3 w-3 text-muted-foreground" />
              ) : null}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="branding">
            <EmailDesignerPanel
              tenantSlug={tenant.slug}
              emailTheme={emailTheme}
              onChange={setEmailTheme}
            />
          </TabsContent>

          <TabsContent value="smtp">
            <TenantSmtpPanel
              tenantSlug={tenant.slug}
              tenantId={tenant.tenantId}
              brandName={draftTheme.branding?.brandName || tenant.name}
              whiteLabelSmtpAllowed={whiteLabelSmtpAllowed}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
