'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Save } from 'lucide-react';
import type {
  CertificateDetail,
  CertificateTemplateConfig,
  EmailThemeConfig,
  ThemeConfig,
} from '@openlms/types';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CertificateDesignerPanel } from '@/components/studio/certificates/CertificateDesignerPanel';
import { EmailDesignerPanel } from '@/components/studio/certificates/EmailDesignerPanel';
import { IssuedCertificatesPanel } from '@/components/studio/certificates/IssuedCertificatesPanel';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

const DEFAULT_CERT_TEMPLATE: CertificateTemplateConfig = {
  orientation: 'landscape',
  title: 'Certificate of Completion',
  subtitle: 'This is to certify that',
  showQrVerification: true,
};

export default function StudioCertificatesPage() {
  const { tenant, basePath } = useTenantContext();

  const [draftTheme, setDraftTheme] = useState<ThemeConfig | null>(null);
  const [certTemplate, setCertTemplate] =
    useState<CertificateTemplateConfig>(DEFAULT_CERT_TEMPLATE);
  const [emailTheme, setEmailTheme] = useState<EmailThemeConfig>({});
  const [certificates, setCertificates] = useState<CertificateDetail[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const [themeRes, certsRes] = await Promise.all([
        fetch('/api/v1/themes/draft', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
        fetch('/api/v1/certificates/tenant', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
      ]);

      const themeData = await themeRes.json().catch(() => null);
      if (!themeRes.ok || !themeData?.theme) {
        throw new Error(themeData?.message || 'Unable to load draft theme.');
      }

      const loadedTheme = themeData.theme as ThemeConfig;
      setDraftTheme(loadedTheme);
      setCertTemplate({
        ...DEFAULT_CERT_TEMPLATE,
        ...(loadedTheme.certificateTemplate || {}),
      });
      setEmailTheme(loadedTheme.emailTheme || {});

      if (certsRes.ok) {
        const certsData = await certsRes.json().catch(() => []);
        setCertificates(Array.isArray(certsData) ? certsData : []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load certificates studio.',
      );
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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

      const nextTheme: ThemeConfig = {
        ...draftTheme,
        certificateTemplate: certTemplate,
        emailTheme,
      };

      const saveRes = await fetch('/api/v1/themes/draft', {
        method: 'PUT',
        credentials: 'include',
        headers,
        body: JSON.stringify(nextTheme),
      });
      if (!saveRes.ok) {
        const data = await saveRes.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to save template draft.');
      }

      const pubRes = await fetch('/api/v1/themes/publish', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ autoFixContrast: true }),
      });
      if (!pubRes.ok) {
        const data = await pubRes.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to publish template updates.');
      }

      setStatusMessage(
        'Certificate design & email branding saved and published.',
      );
      await loadData();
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
            <Award className="h-6 w-6 text-primary" />
            Certificates &amp; Branded Emails
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Customize completion certificate layouts, transactional email themes,
            and manage issued credentials.
          </p>
        </div>

        <Button
          onClick={handleSaveAndPublish}
          disabled={loading || saving || !draftTheme}
        >
          <Save className="mr-2 h-4 w-4" />
          {saving ? 'Publishing...' : 'Save & Publish Templates'}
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
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {statusMessage}
        </div>
      ) : null}

      {loading || !draftTheme ? (
        <div className="h-64 animate-pulse rounded-xl border border-border bg-muted/40" />
      ) : (
        <Tabs defaultValue="designer">
          <TabsList>
            <TabsTrigger value="designer">Certificate Designer</TabsTrigger>
            <TabsTrigger value="emails">Email Branding &amp; Logs</TabsTrigger>
            <TabsTrigger value="issued">
              Issued Credentials ({certificates.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="designer" className="pt-3">
            <CertificateDesignerPanel
              brandName={draftTheme.branding.brandName || tenant.name}
              template={certTemplate}
              primaryColor={draftTheme.colors.light.primary}
              onChange={setCertTemplate}
            />
          </TabsContent>

          <TabsContent value="emails" className="pt-3">
            <EmailDesignerPanel
              tenantSlug={tenant.slug}
              emailTheme={emailTheme}
              onChange={setEmailTheme}
            />
          </TabsContent>

          <TabsContent value="issued" className="pt-3">
            <IssuedCertificatesPanel
              tenantSlug={tenant.slug}
              basePath={basePath}
              certificates={certificates}
              onReload={loadData}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
