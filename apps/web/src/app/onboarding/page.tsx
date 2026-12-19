'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { TenantPlan } from '@openlms/types';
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
  formatPlanBadgeLabel,
  getSaasPricingUrl,
  resolveWorkspaceUrls,
} from '@/lib/client/tenant-usage';
import { getPlatformRootDomain } from '@/lib/tenant-routing';

interface MeActor {
  userId: string;
  email?: string;
  firstName?: string;
  lastName?: string;
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function OnboardingForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [actor, setActor] = useState<MeActor | null>(null);
  const [saasPlansEnabled, setSaasPlansEnabled] = useState(false);
  const [entitledPlan, setEntitledPlan] = useState<string>(TenantPlan.DEMO);
  const [entitledPlanLabel, setEntitledPlanLabel] = useState<string | null>(
    null,
  );
  const [maxAcademies, setMaxAcademies] = useState<number>(1);
  const [existingCount, setExistingCount] = useState<number>(0);
  const [academyName, setAcademyName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rootDomain = getPlatformRootDomain();

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const meRes = await fetch('/api/v1/auth/me', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!meRes.ok) {
        router.replace('/login?next=/onboarding');
        return;
      }
      const meData = await meRes.json().catch(() => null);
      if (!meData?.actor?.userId) {
        router.replace('/login?next=/onboarding');
        return;
      }
      setActor(meData.actor);
      const plansEnabled = Boolean(meData.saasPlansEnabled);
      setSaasPlansEnabled(plansEnabled);
      if (meData.entitledPlan) {
        setEntitledPlan(meData.entitledPlan);
      }
      if (meData?.entitlements?.label) {
        setEntitledPlanLabel(String(meData.entitlements.label));
      }
      let resolvedMaxAcademies = Number(meData?.entitlements?.maxAcademies || 1);

      const pendingOrderId = searchParams.get('billingOrderId');
      if (pendingOrderId) {
        const verifyRes = await fetch(
          `/api/v1/platform-billing/orders/${encodeURIComponent(pendingOrderId)}/verify`,
          {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          },
        );
        const verifyData = await verifyRes.json().catch(() => ({}));
        if (verifyRes.ok && verifyData?.status === 'completed') {
          if (!verifyData.provisioned) {
            await fetch(
              `/api/v1/platform-billing/orders/${encodeURIComponent(pendingOrderId)}/claim`,
              {
                method: 'POST',
                credentials: 'include',
              },
            );
          }
          if (verifyData.plan) {
            setEntitledPlan(verifyData.plan);
          }
          const refreshedMe = await fetch('/api/v1/auth/me', {
            credentials: 'include',
            cache: 'no-store',
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          if (refreshedMe?.entitlements?.maxAcademies) {
            resolvedMaxAcademies = Number(refreshedMe.entitlements.maxAcademies);
          }
          router.replace('/onboarding');
        }
      }
      setMaxAcademies(resolvedMaxAcademies);

      const wsRes = await fetch('/api/v1/tenants/my-workspaces', {
        credentials: 'include',
        cache: 'no-store',
      }).catch(() => null);
      if (wsRes && wsRes.ok) {
        const wsList = (await wsRes.json().catch(() => [])) as Array<{
          slug: string;
          status?: string;
          primaryHost?: string;
          studioUrl?: string;
          storefrontUrl?: string;
        }>;
        const list = Array.isArray(wsList) ? wsList : [];
        const activeCount = list.filter((w) => w.status !== 'suspended').length;
        setExistingCount(activeCount);
        if (plansEnabled && activeCount >= resolvedMaxAcademies) {
          if (list.length === 1 && activeCount === 1) {
            const urls = resolveWorkspaceUrls(list[0]);
            if (urls.studioUrl.startsWith('http')) {
              window.location.href = urls.studioUrl;
            } else {
              router.replace(urls.studioUrl);
            }
          } else {
            router.replace('/workspace');
          }
          return;
        }
      }
    } catch {
      router.replace('/login?next=/onboarding');
    } finally {
      setCheckingAuth(false);
    }
  }, [router, searchParams]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const handleAcademyNameChange = (value: string) => {
    setAcademyName(value);
    if (!slugTouched) {
      setSlug(toSlug(value));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalizedSlug = toSlug(slug);
    if (normalizedSlug.length < 3) {
      setError('Subdomain slug must be at least 3 characters (letters, numbers, hyphens).');
      return;
    }

    setLoading(true);
    try {
      const tenantRes = await fetch('/api/v1/tenants', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: academyName.trim(),
          slug: normalizedSlug,
        }),
      });
      const tenantData = await tenantRes.json().catch(() => ({}));
      if (!tenantRes.ok) {
        setError(tenantData.message || 'Unable to create academy workspace.');
        return;
      }

      const createdSlug = tenantData?.tenant?.slug || normalizedSlug;
      const urls = resolveWorkspaceUrls({ slug: createdSlug });
      router.push(urls.studioUrl);
    } catch {
      setError('Unable to reach backend API.');
    } finally {
      setLoading(false);
    }
  };

  if (checkingAuth) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
        <Card>
          <CardHeader>
            <CardTitle>Preparing academy setup...</CardTitle>
            <CardDescription>
              Verifying your signed-in account and active plan.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <div className="mb-6 flex items-center justify-between">
        <Link
          href="/workspace"
          className="text-xs font-medium text-primary hover:underline"
        >
          ← Workspace Console
        </Link>
        {saasPlansEnabled ? (
          <Badge
            variant={entitledPlan === TenantPlan.DEMO ? 'secondary' : 'default'}
          >
            <Sparkles className="mr-1 h-3 w-3" />
            {formatPlanBadgeLabel(entitledPlan, entitledPlanLabel)} Plan
          </Badge>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Launch Your Academy</CardTitle>
          <CardDescription>
            {saasPlansEnabled
              ? actor?.email
                ? `Signed in as ${actor.email}. Setting up academy ${existingCount + 1} of ${maxAcademies}.`
                : `Choose an academy name and workspace URL to open Studio (${existingCount + 1}/${maxAcademies}).`
              : actor?.email
                ? `Signed in as ${actor.email}. Setting up academy #${existingCount + 1}.`
                : 'Choose an academy name and workspace URL to open Admin Studio.'}
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="academyName">Academy / Organization Name</Label>
              <Input
                id="academyName"
                required
                minLength={2}
                maxLength={100}
                value={academyName}
                onChange={(e) => handleAcademyNameChange(e.target.value)}
                placeholder="Leadership Excellence Institute"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="slug">Workspace Subdomain Slug</Label>
              <Input
                id="slug"
                required
                minLength={3}
                maxLength={48}
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                placeholder="leadership-institute"
              />
              <p className="text-xs text-muted-foreground">
                Academy URL:{' '}
                <code className="font-mono text-foreground">
                  {toSlug(slug) || 'your-slug'}.{rootDomain}
                </code>
              </p>
            </div>

            {saasPlansEnabled && entitledPlan === TenantPlan.DEMO ? (
              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                <span>Launching on the Free plan. Need custom domains or Edge CDN?</span>
                <a
                  href={getSaasPricingUrl()}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center font-semibold text-primary hover:underline"
                >
                  View Plans <ArrowUpRight className="ml-0.5 h-3 w-3" />
                </a>
              </div>
            ) : null}

            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </CardContent>

          <CardFooter>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Provisioning Academy...' : 'Create Academy & Open Studio'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}

export default function TenantOnboardingPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
          <div className="text-sm text-muted-foreground">Loading onboarding...</div>
        </main>
      }
    >
      <OnboardingForm />
    </Suspense>
  );
}
