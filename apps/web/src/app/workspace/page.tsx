'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Film,
  Globe,
  GraduationCap,
  Layers,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  formatStorageBytes,
  isTopPlanTier,
  PLAN_ENTITLEMENTS,
  TenantPlan,
  TenantStatus,
  normalizePlanKey,
  type PlanEntitlements,
  type WorkspaceSummary,
  type WorkspaceQuotasSummary,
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
import { Progress } from '@/components/ui/progress';
import {
  extractApiErrorMessage,
  revalidateTenantStorefront,
} from '@/lib/client/tenant-client';
import {
  formatPlanBadgeLabel,
  getSaasPricingUrl,
  resolveWorkspaceUrls,
} from '@/lib/client/tenant-usage';
import { WorkspaceSkeleton } from './WorkspaceSkeleton';

interface MeActor {
  userId: string;
  email?: string;
  firstName?: string;
  lastName?: string;
}

function computeProgress(used: number, max: number | null): number {
  if (!max || max <= 0) return 0;
  return Math.min(100, Math.round((used / max) * 100));
}



function WorkspaceConsoleContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [actor, setActor] = useState<MeActor | null>(null);
  const [saasPlansEnabled, setSaasPlansEnabled] = useState(false);
  const [entitledPlan, setEntitledPlan] = useState<string>(TenantPlan.DEMO);
  const [serverEntitlements, setServerEntitlements] =
    useState<PlanEntitlements | null>(null);
  const [maxAcademies, setMaxAcademies] = useState<number>(1);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [workspaceQuotas, setWorkspaceQuotas] =
    useState<WorkspaceQuotasSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWorkspaceConsole = useCallback(async () => {
    setLoading(true);
    try {
      const meRes = await fetch('/api/v1/auth/me', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!meRes.ok) {
        router.replace('/login?next=/workspace');
        return;
      }
      const meData = await meRes.json().catch(() => null);
      const currentActor = meData?.actor || null;
      if (!currentActor?.userId) {
        router.replace('/login?next=/workspace');
        return;
      }
      setActor(currentActor);
      setSaasPlansEnabled(Boolean(meData?.saasPlansEnabled));
      if (meData?.entitledPlan) {
        setEntitledPlan(meData.entitledPlan);
      }
      if (meData?.entitlements) {
        setServerEntitlements(meData.entitlements as PlanEntitlements);
      }
      if (meData?.entitlements?.maxAcademies) {
        setMaxAcademies(Number(meData.entitlements.maxAcademies));
      }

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
          setStatusMsg(
            `Account plan updated to ${formatPlanBadgeLabel(verifyData.plan)}.`,
          );
          router.replace('/workspace');
        }
      }

      const wsRes = await fetch('/api/v1/tenants/my-workspaces', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (wsRes.ok) {
        const wsData = await wsRes.json().catch(() => []);
        if (Array.isArray(wsData)) setWorkspaces(wsData);
      }
      const quotasRes = await fetch('/api/v1/workspace/quotas', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (quotasRes.ok) {
        const quotaData =
          (await quotasRes.json()) as WorkspaceQuotasSummary;
        setWorkspaceQuotas(quotaData);
      }
    } catch {
      setErrorMsg('Failed to load workspace console.');
    } finally {
      setLoading(false);
    }
  }, [router, searchParams]);

  useEffect(() => {
    void loadWorkspaceConsole();
  }, [loadWorkspaceConsole]);

  const handleSignOut = async () => {
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined);
    router.push('/login');
  };

  const handleActivateWorkspace = async (ws: WorkspaceSummary) => {
    setActivatingId(ws.tenantId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/v1/tenants/${ws.tenantId}/activate`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(
          extractApiErrorMessage(data, 'Unable to switch active academy.'),
        );
        return;
      }
      await Promise.all(
        workspaces.map((item) =>
          revalidateTenantStorefront(item.slug, item.primaryHost),
        ),
      );
      setStatusMsg(
        `"${ws.name}" is now active. Any overflow academy beyond your plan limit was paused safely.`,
      );
      await loadWorkspaceConsole();
    } finally {
      setActivatingId(null);
    }
  };

  if (loading) {
    return <WorkspaceSkeleton />;
  }

  const canonicalPlan = normalizePlanKey(entitledPlan);
  const accountEntitlements =
    serverEntitlements || PLAN_ENTITLEMENTS[TenantPlan.DEMO];
  const isTopPlan = isTopPlanTier(canonicalPlan, accountEntitlements);
  const activeWorkspacesCount = workspaces.filter(
    (w) => w.status !== TenantStatus.SUSPENDED,
  ).length;
  const pausedWorkspacesCount = workspaces.filter(
    (w) => w.status === TenantStatus.SUSPENDED,
  ).length;
  const totalCoursesCount = workspaces.reduce(
    (sum, w) => sum + (w.usage?.coursesCount || 0),
    0,
  );
  const totalVideosCount = workspaces.reduce(
    (sum, w) => sum + (w.usage?.videosCount || 0),
    0,
  );
  const academyLimitReached =
    saasPlansEnabled && activeWorkspacesCount >= maxAcademies;
  const accountPricingUrl = getSaasPricingUrl();
  const displayName = actor?.firstName
    ? `${actor.firstName} ${actor.lastName || ''}`.trim()
    : actor?.email || 'Account';
  const initials = (actor?.firstName || actor?.email || 'A')
    .charAt(0)
    .toUpperCase();
  const quotasByTenant = new Map(
    (workspaceQuotas?.academies || []).map((academy) => [
      academy.tenantId,
      academy,
    ]),
  );

  return (
    <div className="min-h-screen bg-muted/30 text-foreground">
      {/* Top Console Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-xs font-extrabold text-primary-foreground shadow-sm">
              CR
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-foreground">
                Workspace Console
              </p>
              <p className="text-[11px] text-muted-foreground">
                Academy Management
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {saasPlansEnabled ? (
              <>
                <Badge
                  variant={
                    canonicalPlan === TenantPlan.DEMO ? 'secondary' : 'default'
                  }
                  className="hidden gap-1 sm:inline-flex"
                >
                  <Sparkles className="h-3 w-3" />
                  {formatPlanBadgeLabel(canonicalPlan, accountEntitlements.label)}
                </Badge>

                {!isTopPlan ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={accountPricingUrl} target="_blank" rel="noreferrer">
                      Upgrade <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                    </a>
                  </Button>
                ) : null}
              </>
            ) : null}

            <div className="hidden items-center gap-2 rounded-full border border-border bg-muted/50 py-1 pl-1.5 pr-3 md:flex">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                {initials}
              </span>
              <span className="max-w-[160px] truncate text-xs font-medium text-foreground">
                {actor?.email || displayName}
              </span>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {/* Welcome Header & Primary CTA */}
        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Welcome back, {actor?.firstName || 'Creator'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {saasPlansEnabled
                ? 'Launch Admin Studio, preview storefronts, and manage account-wide quotas across your academies.'
                : 'Launch Admin Studio, preview storefronts, and manage all academies connected to this account.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {academyLimitReached ? (
              <Button
                type="button"
                variant="outline"
                disabled
                title={`Active academy limit reached (${activeWorkspacesCount}/${maxAcademies}) on your ${formatPlanBadgeLabel(canonicalPlan, accountEntitlements.label)} plan.`}
              >
                <Lock className="mr-1.5 h-4 w-4" />
                Active Limit ({activeWorkspacesCount}/{maxAcademies})
              </Button>
            ) : (
              <Button asChild>
                <Link href="/onboarding">
                  <Plus className="mr-1.5 h-4 w-4" />
                  Create Academy
                </Link>
              </Button>
            )}
          </div>
        </section>

        {/* Account KPI Summary Cards */}
        {saasPlansEnabled ? (
          <section className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Account Plan
                  </p>
                  <p className="text-xl font-bold text-foreground">
                    {formatPlanBadgeLabel(canonicalPlan, accountEntitlements.label)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {accountEntitlements.maxCourses === null
                      ? 'Unlimited courses'
                      : `${accountEntitlements.maxCourses} ${accountEntitlements.maxCourses === 1 ? 'course' : 'courses'}`}{' '}
                    ·{' '}
                    {accountEntitlements.maxVideoStorageBytes === null
                      ? 'Unlimited video storage'
                      : `${formatStorageBytes(accountEntitlements.maxVideoStorageBytes)} storage`}
                    /academy
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Sparkles className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-2.5 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      Active Academies
                    </p>
                    <p className="text-xl font-bold text-foreground">
                      {activeWorkspacesCount}{' '}
                      <span className="text-sm font-normal text-muted-foreground">
                        / {maxAcademies}
                      </span>
                      {pausedWorkspacesCount > 0 ? (
                        <span className="ml-2 text-xs font-medium text-amber-600 dark:text-amber-400">
                          ({pausedWorkspacesCount} paused)
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Layers className="h-5 w-5" />
                  </div>
                </div>
                <Progress
                  value={computeProgress(activeWorkspacesCount, maxAcademies)}
                  className="h-1.5"
                />
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Academy address
                  </p>
                  <p className="text-xl font-bold text-foreground">
                    {accountEntitlements.customDomains
                      ? 'Custom domain'
                      : 'Free academy address'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {accountEntitlements.customDomains
                      ? 'Automatic SSL included'
                      : 'Free academy address included'}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Globe className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </section>
        ) : (
          <section className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Academies
                  </p>
                  <p className="text-xl font-bold text-foreground">
                    {activeWorkspacesCount}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Active workspaces on this account
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Layers className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Programs
                  </p>
                  <p className="text-xl font-bold text-foreground">
                    {totalCoursesCount}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Courses across your academies
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <GraduationCap className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex items-center justify-between p-5">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    Video Library
                  </p>
                  <p className="text-xl font-bold text-foreground">
                    {totalVideosCount}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Hosted videos across your academies
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Film className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </section>
        )}

        {saasPlansEnabled && pausedWorkspacesCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-xs leading-relaxed">
                <strong>
                  {pausedWorkspacesCount}{' '}
                  {pausedWorkspacesCount === 1 ? 'academy is' : 'academies are'}{' '}
                  paused
                </strong>{' '}
                because your {formatPlanBadgeLabel(canonicalPlan, accountEntitlements.label)} plan supports
                up to {maxAcademies} active{' '}
                {maxAcademies === 1 ? 'academy' : 'academies'}. All courses and
                student records remain safely preserved—swap active academies
                below or upgrade to reactivate all.
              </p>
            </div>
            {!isTopPlan ? (
              <Button asChild size="sm" variant="outline">
                <a href={accountPricingUrl} target="_blank" rel="noreferrer">
                  Upgrade Plan <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                </a>
              </Button>
            ) : null}
          </div>
        ) : null}

        {statusMsg ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-foreground">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            <span>{statusMsg}</span>
          </div>
        ) : null}

        {errorMsg ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {errorMsg}
          </div>
        ) : null}

        {/* Academies Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Your Academies ({workspaces.length})
            </h2>
          </div>

          {workspaces.length === 0 ? (
            <Card className="border-dashed">
              <CardHeader className="items-center py-10 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <CardTitle>No academies launched yet</CardTitle>
                <CardDescription className="max-w-md">
                  Create your first white-label academy workspace to organize
                  programs, upload videos, and configure your academy site.
                </CardDescription>
              </CardHeader>
              <CardFooter className="justify-center pb-10">
                <Button asChild size="lg">
                  <Link href="/onboarding">
                    <Plus className="mr-1.5 h-4 w-4" />
                    Launch Your First Academy
                  </Link>
                </Button>
              </CardFooter>
            </Card>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {workspaces.map((ws) => {
                const urls = resolveWorkspaceUrls(ws);
                const isExternalStudio =
                  urls.studioUrl.startsWith('http://') ||
                  urls.studioUrl.startsWith('https://');
                const coursePct = computeProgress(
                  ws.usage.coursesCount,
                  ws.entitlements.maxCourses,
                );
                const videoStorageUsed = ws.usage.videoStorageBytes ?? 0;
                const videoStorageMax = ws.entitlements.maxVideoStorageBytes;
                const videoStoragePct = computeProgress(
                  videoStorageUsed,
                  videoStorageMax,
                );
                const studentQuota = quotasByTenant.get(ws.tenantId);
                const monogram = ws.name.trim().charAt(0).toUpperCase() || 'A';
                const isPaused = ws.status === TenantStatus.SUSPENDED;
                const isSwapping = activatingId === ws.tenantId;

                return (
                  <Card
                    key={ws.tenantId}
                    className={`flex flex-col justify-between transition-all ${isPaused
                        ? 'border-amber-500/40 bg-card/70 opacity-90'
                        : 'hover:border-primary/40 hover:shadow-md'
                      }`}
                  >
                    <CardHeader className="pb-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-bold ${isPaused
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-primary/10 text-primary'
                              }`}
                          >
                            {monogram}
                          </div>
                          <div className="min-w-0">
                            <CardTitle className="truncate text-lg">
                              {ws.name}
                            </CardTitle>
                            <CardDescription className="mt-0.5 truncate font-mono text-xs">
                              {urls.displayHost}
                            </CardDescription>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isPaused ? (
                            <Badge
                              variant="outline"
                              className="gap-1 border-amber-500/50 text-[11px] text-amber-600 dark:text-amber-400"
                            >
                              <PauseCircle className="h-3 w-3" />
                              {saasPlansEnabled
                                ? 'Paused · Plan Limit'
                                : 'Paused'}
                            </Badge>
                          ) : (
                            <Badge
                              variant="secondary"
                              className="gap-1 text-[11px] text-emerald-700 dark:text-emerald-300"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Active
                            </Badge>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-3 text-sm">
                      <div className="space-y-3.5 rounded-xl border border-border bg-muted/30 p-4">
                        {/* Programs */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="inline-flex min-w-0 items-center gap-2 font-medium text-muted-foreground">
                              <GraduationCap className="h-3.5 w-3.5 shrink-0 text-primary" />
                              <span className="truncate">Programs</span>
                            </span>
                            <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-foreground">
                              {saasPlansEnabled ? (
                                <>
                                  {ws.usage.coursesCount}
                                  <span className="font-normal text-muted-foreground">
                                    {' '}
                                    / {ws.entitlements.maxCourses ?? '∞'}
                                  </span>
                                </>
                              ) : (
                                ws.usage.coursesCount
                              )}
                            </span>
                          </div>

                          {saasPlansEnabled ? (
                            ws.entitlements.maxCourses !== null ? (
                              <Progress value={coursePct} className="h-1.5" />
                            ) : (
                              <p className="text-[11px] text-muted-foreground">
                                Unlimited capacity
                              </p>
                            )
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              Published &amp; draft courses
                            </p>
                          )}
                        </div>

                        {/* Video Storage */}
                        <div className="space-y-1.5 border-t border-border/60 pt-3">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="inline-flex min-w-0 items-center gap-2 font-medium text-muted-foreground">
                              <Film className="h-3.5 w-3.5 shrink-0 text-primary" />
                              <span className="truncate">Video Storage</span>
                              <span className="shrink-0 rounded-md bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground ring-1 ring-border">
                                {ws.usage.videosCount}{' '}
                                {ws.usage.videosCount === 1 ? 'video' : 'videos'}
                              </span>
                            </span>
                            <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-foreground">
                              {saasPlansEnabled ? (
                                <>
                                  {formatStorageBytes(videoStorageUsed)}
                                  <span className="font-normal text-muted-foreground">
                                    {' '}
                                    /{' '}
                                    {videoStorageMax === null
                                      ? '∞'
                                      : formatStorageBytes(videoStorageMax)}
                                  </span>
                                </>
                              ) : (
                                formatStorageBytes(videoStorageUsed)
                              )}
                            </span>
                          </div>

                          {saasPlansEnabled ? (
                            videoStorageMax !== null ? (
                              <Progress
                                value={videoStoragePct}
                                className="h-1.5"
                              />
                            ) : (
                              <p className="text-[11px] text-muted-foreground">
                                Unlimited video storage
                              </p>
                            )
                          ) : (
                            <p className="text-[11px] text-muted-foreground">
                              Hosted video storage used
                            </p>
                          )}
                        </div>

                        {/* Active Students */}
                        {saasPlansEnabled ? (
                          <div className="space-y-1.5 border-t border-border/60 pt-3">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <span className="inline-flex min-w-0 items-center gap-2 font-medium text-muted-foreground">
                                <Users className="h-3.5 w-3.5 shrink-0 text-primary" />
                                <span className="truncate">Active Students</span>
                                <span className="shrink-0 rounded-md bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground ring-1 ring-border">
                                  Monthly
                                </span>
                              </span>
                              <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-foreground">
                                {studentQuota?.activeStudentsUsed ?? 0}
                                <span className="font-normal text-muted-foreground">
                                  {' '}
                                  /{' '}
                                  {studentQuota?.activeStudentsMax ??
                                    accountEntitlements.maxActiveStudentsPerMonth}
                                </span>
                              </span>
                            </div>
                            {(() => {
                              const warning =
                                studentQuota?.quotaWarningLevel || 0;
                              const used = studentQuota?.activeStudentsUsed ?? 0;
                              const max =
                                studentQuota?.activeStudentsMax ??
                                accountEntitlements.maxActiveStudentsPerMonth;
                              const graceEndsAt =
                                studentQuota?.gracePeriodEndsAt;
                              const canUpgrade =
                                warning === 80 ||
                                warning < 100 ||
                                !graceEndsAt ||
                                Date.now() >= new Date(graceEndsAt).getTime();
                              return (
                                <>
                                  <Progress
                                    value={computeProgress(used, max)}
                                    className={`h-1.5 ${
                                      warning >= 100
                                        ? '[&>div]:bg-destructive'
                                        : warning >= 80
                                          ? '[&>div]:bg-amber-500'
                                          : ''
                                    }`}
                                  />
                                  {warning >= 80 && canUpgrade ? (
                                    <div
                                      className={`flex items-center justify-between gap-2 text-[11px] ${
                                        warning >= 100
                                          ? 'text-destructive'
                                          : 'text-amber-700 dark:text-amber-400'
                                      }`}
                                    >
                                      <span>
                                        {warning >= 100
                                          ? 'Monthly allowance reached'
                                          : '80% of monthly allowance used'}
                                      </span>
                                      <a
                                        href={accountPricingUrl}
                                        className="font-semibold underline underline-offset-2"
                                      >
                                        Upgrade
                                      </a>
                                    </div>
                                  ) : warning >= 100 ? (
                                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                      Your 72-hour grace period is active.
                                    </p>
                                  ) : null}
                                </>
                              );
                            })()}
                          </div>
                        ) : null}
                      </div>
                    </CardContent>

                    <CardFooter className="flex items-center justify-between gap-2 border-t border-border bg-muted/15 px-6 py-3.5">
                      {isPaused ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="default"
                            disabled={Boolean(activatingId)}
                            onClick={() => void handleActivateWorkspace(ws)}
                            className="flex-1"
                          >
                            <PlayCircle className="mr-1.5 h-3.5 w-3.5" />
                            {isSwapping ? 'Switching...' : 'Make This Active'}
                          </Button>
                          {saasPlansEnabled && !isTopPlan ? (
                            <Button asChild size="sm" variant="outline">
                              <a
                                href={accountPricingUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Upgrade <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                              </a>
                            </Button>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <Button asChild size="sm" className="flex-1">
                            {isExternalStudio ? (
                              <a
                                href={urls.studioUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Open Studio{' '}
                                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <Link href={urls.studioUrl}>
                                Open Studio{' '}
                                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                              </Link>
                            )}
                          </Button>

                          <Button asChild size="sm" variant="outline">
                            {isExternalStudio ? (
                              <a
                                href={urls.storefrontUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Live Site{' '}
                                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <Link href={urls.storefrontUrl}>
                                Live Site{' '}
                                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                              </Link>
                            )}
                          </Button>
                        </>
                      )}
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default function AppWorkspacePage() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WorkspaceConsoleContent />
    </Suspense>
  );
}
