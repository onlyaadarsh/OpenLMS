'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  CreditCard,
  Globe,
  Mail,
  Save,
  ShieldCheck,
} from 'lucide-react';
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
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { UserProfileEditor } from '@/components/profile/UserProfileEditor';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

export default function StudioSettingsPage() {
  const { tenant, basePath } = useTenantContext();

  const [academyName, setAcademyName] = useState(tenant.name);
  const [defaultCurrency, setDefaultCurrency] = useState(
    tenant.settings.defaultCurrency || 'USD',
  );
  const [allowSelfSignup, setAllowSelfSignup] = useState(
    tenant.settings.allowSelfSignup,
  );

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTenantDetails = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/tenants/current', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.tenant) {
        setAcademyName(data.tenant.name);
        if (data.tenant.settings) {
          setDefaultCurrency(data.tenant.settings.defaultCurrency || 'USD');
          setAllowSelfSignup(data.tenant.settings.allowSelfSignup !== false);
        }
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadTenantDetails();
  }, [loadTenantDetails]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(null);

    try {
      const res = await fetch('/api/v1/tenants/current', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          name: academyName.trim(),
          settings: {
            defaultCurrency: defaultCurrency.trim().toUpperCase(),
            allowSelfSignup,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to update workspace settings.');
        return;
      }

      await fetch('/api/revalidate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: tenant.slug, host: tenant.host }),
      }).catch(() => undefined);

      setSavedNotice('Workspace settings saved.');
      await loadTenantDetails();
    } finally {
      setSaving(false);
    }
  };

  if (loadingProfile) {
    return <StudioPageSkeleton variant="form" />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">
          Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your personal admin profile, workspace defaults, billing
          currency, and learner registration rules.
        </p>
      </div>

      {/* Personal User Profile Section */}
      <UserProfileEditor
        title="Your Profile"
        description="Update your personal name, profile photo, phone number, or reset your account password."
      />

      {/* Workspace Settings Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">Workspace Profile</CardTitle>
          </div>
          <CardDescription>
            Slug: <code>{tenant.slug}</code>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="academy-name">Academy Name</Label>
                <Input
                  id="academy-name"
                  required
                  value={academyName}
                  onChange={(e) => setAcademyName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="default-currency">Default Currency</Label>
                <CurrencySelect
                  id="default-currency"
                  value={defaultCurrency}
                  onValueChange={setDefaultCurrency}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={allowSelfSignup}
                onChange={(e) => setAllowSelfSignup(e.target.checked)}
              />
              Allow learners to self-register on the storefront
            </label>

            {error ? (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            ) : null}

            {savedNotice ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {savedNotice}
              </p>
            ) : null}

            <Button type="submit" size="sm" disabled={saving}>
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Workspace Settings'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Globe className="h-4 w-4 text-primary" />
                Domains &amp; TLS
              </CardTitle>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={withBasePath(basePath, '/studio/domains')}>
                Configure
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <CreditCard className="h-4 w-4 text-primary" />
                Payment Gateways
              </CardTitle>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={withBasePath(basePath, '/studio/payments')}>
                Open
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Award className="h-4 w-4 text-primary" />
                Certificates
              </CardTitle>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={withBasePath(basePath, '/studio/certificates')}>
                Open
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Mail className="h-4 w-4 text-primary" />
                Emails
              </CardTitle>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={withBasePath(basePath, '/studio/emails')}>
                Open
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}
