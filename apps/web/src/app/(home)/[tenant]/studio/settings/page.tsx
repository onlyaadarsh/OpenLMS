'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  CreditCard,
  Globe,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { TenantGoogleAuthPanel } from '@/components/studio/settings/TenantGoogleAuthPanel';
import { UserProfileEditor } from '@/components/profile/UserProfileEditor';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
  revalidateTenantStorefront,
  withBasePath,
} from '@/lib/client/tenant-client';
import { useTenantUsage } from '@/lib/client/tenant-usage';

interface TrashedProgram {
  _id: string;
  title: string;
  slug: string;
  category?: string;
  total_lessons?: number;
  deleted_at?: string;
}

export default function StudioSettingsPage() {
  const { tenant, basePath } = useTenantContext();
  const { customAuthProvidersAllowed } = useTenantUsage(tenant.slug);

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

  const [trashedPrograms, setTrashedPrograms] = useState<TrashedProgram[]>([]);
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null);
  const [trashNotice, setTrashNotice] = useState<string | null>(null);
  const [trashError, setTrashError] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<TrashedProgram | null>(null);

  const loadTrash = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/courses/manage/trash', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json().catch(() => []);
        if (Array.isArray(data)) setTrashedPrograms(data);
      }
    } catch {
      // ignore transient trash load failures
    }
  }, [tenant.slug]);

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
    void loadTenantDetails();
    void loadTrash();
  }, [loadTenantDetails, loadTrash]);

  const handleRestoreProgram = async (program: TrashedProgram) => {
    setTrashBusyId(program._id);
    setTrashNotice(null);
    setTrashError(null);
    try {
      const res = await fetch(`/api/v1/courses/${program._id}/restore`, {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTrashError(
          extractApiErrorMessage(data, 'Unable to restore program.'),
        );
        return;
      }
      await revalidateTenantStorefront(tenant.slug, tenant.host);
      setTrashNotice(`Restored "${program.title}" as a private draft.`);
      await loadTrash();
    } finally {
      setTrashBusyId(null);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!purgeTarget) return;
    setTrashBusyId(purgeTarget._id);
    setTrashNotice(null);
    setTrashError(null);
    try {
      const res = await fetch(
        `/api/v1/courses/${purgeTarget._id}/permanent`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: buildTenantClientHeaders(tenant.slug),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTrashError(
          extractApiErrorMessage(data, 'Unable to permanently delete program.'),
        );
        return;
      }
      const deletedTitle = purgeTarget.title;
      setPurgeTarget(null);
      await revalidateTenantStorefront(tenant.slug, tenant.host);
      setTrashNotice(`Permanently deleted "${deletedTitle}".`);
      await loadTrash();
    } finally {
      setTrashBusyId(null);
    }
  };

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

      {/* Student White-Label Google Login Configuration */}
      <TenantGoogleAuthPanel
        tenantSlug={tenant.slug}
        customAuthProvidersAllowed={customAuthProvidersAllowed}
      />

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

      {/* Deleted Programs (Trash) Section */}
      <Card id="trash">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Trash2 className="h-5 w-5 text-destructive" />
            <CardTitle className="text-base">
              Deleted Programs (Trash)
            </CardTitle>
          </div>
          <CardDescription>
            Soft-deleted programs are hidden from learners. Restore a program to
            draft status or permanently delete it and all its modules and lessons.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {trashNotice ? (
            <p className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {trashNotice}
            </p>
          ) : null}

          {trashError ? (
            <p
              className="flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              role="alert"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {trashError}
            </p>
          ) : null}

          {trashedPrograms.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              Trash is empty. Deleted programs will appear here for recovery or
              permanent removal.
            </div>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {trashedPrograms.map((program) => {
                const isBusy = trashBusyId === program._id;
                return (
                  <div
                    key={program._id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate font-medium text-foreground">
                        {program.title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">/{program.slug}</span>
                        {program.category ? ` · ${program.category}` : ''}
                        {typeof program.total_lessons === 'number'
                          ? ` · ${program.total_lessons} lessons`
                          : ''}
                        {program.deleted_at
                          ? ` · Deleted ${new Date(program.deleted_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => void handleRestoreProgram(program)}
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                        Restore
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={isBusy}
                        onClick={() => setPurgeTarget(program)}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        Delete Permanently
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(purgeTarget)}
        onOpenChange={(open) => {
          if (!open && !trashBusyId) setPurgeTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Delete program permanently?
            </DialogTitle>
            <DialogDescription>
              This action cannot be undone.{' '}
              <strong className="text-foreground">{purgeTarget?.title}</strong>,
              including all of its modules and lessons, will be permanently erased
              from your workspace.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(trashBusyId)}
              onClick={() => setPurgeTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={Boolean(trashBusyId)}
              onClick={() => void handleConfirmPermanentDelete()}
            >
              {trashBusyId === purgeTarget?._id
                ? 'Deleting...'
                : 'Delete Permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
