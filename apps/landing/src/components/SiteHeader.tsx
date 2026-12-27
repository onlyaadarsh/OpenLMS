'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  LogOut,
  Menu,
  Sparkles,
  X,
} from 'lucide-react';
import type { PlanEntitlements } from '@openlms/types';
import { BrandLogoMark } from '@/components/BrandLogoMark';
import {
  formatPlanLabel,
  getPlanRank,
  type LandingActor,
} from '@/lib/use-saas-billing';
import { siteConfig } from '../../site.config';
import { themeConfig } from '../../theme.config';

interface SiteHeaderProps {
  authChecked: boolean;
  actor: LandingActor | null;
  entitledPlan: string | null | undefined;
  plans: PlanEntitlements[];
  appConsoleUrl: string;
  onGetStarted: () => void;
  onSignOut: () => void;
}

export function SiteHeader({
  authChecked,
  actor,
  entitledPlan,
  plans,
  appConsoleUrl,
  onGetStarted,
  onSignOut,
}: SiteHeaderProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const canUpgrade = useMemo(() => {
    if (!actor || !plans.length) return false;
    const currentRank = getPlanRank(entitledPlan, plans);
    return plans.some((plan) => getPlanRank(plan.plan, plans) > currentRank);
  }, [actor, entitledPlan, plans]);

  const planLabel = formatPlanLabel(entitledPlan, plans);
  const displayName = actor
    ? `${actor.firstName || ''} ${actor.lastName || ''}`.trim() ||
      actor.email.split('@')[0]
    : '';
  const initials = displayName
    ? displayName
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('')
    : 'U';

  useEffect(() => {
    if (!profileOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setProfileOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [profileOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-line/70 bg-canvas/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-ink-950 transition-opacity hover:opacity-85"
        >
          <BrandLogoMark className="h-7 w-7 shrink-0" />
          <span className="font-display text-[15px] font-extrabold tracking-tight text-ink-950">
            {themeConfig.brand.name}
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 md:flex"
        >
          {siteConfig.headerNav.map((item) => {
            const isActive =
              item.href === pathname ||
              (item.href !== '/' && pathname.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-ink-100 text-ink-950'
                    : 'text-ink-600 hover:bg-ink-100/70 hover:text-ink-950'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {authChecked && actor ? (
            <>
              {canUpgrade ? (
                <Link
                  href="/pricing#plans"
                  className="upgrade-btn-shine hidden items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white transition hover:-translate-y-0.5 sm:inline-flex"
                  title={`Current plan: ${planLabel}. Compare plans and upgrade.`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Upgrade
                </Link>
              ) : null}

              <a
                href={`${appConsoleUrl}/workspace`}
                target="_blank"
                rel="noopener noreferrer"
                className="cta-sheen hidden items-center gap-1.5 rounded-full bg-ink-950 px-4 py-1.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-ink-800 sm:inline-flex"
              >
                Open App <ArrowRight className="h-3.5 w-3.5" />
              </a>

              {/* Profile Menu replacing bare logout button */}
              <div ref={profileRef} className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  aria-label="Open profile menu"
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface p-0.5 pr-2 text-ink-800 shadow-card-soft transition hover:border-line-strong hover:bg-ink-50"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-800">
                    {initials}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-ink-500 transition-transform duration-200 ${
                      profileOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {profileOpen ? (
                  <div
                    role="menu"
                    className="tab-panel-enter absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-surface shadow-card-hover"
                  >
                    <div className="border-b border-line bg-canvas/70 px-4 py-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">
                            {initials}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-ink-950">
                              {displayName}
                            </p>
                            <p className="truncate text-xs text-ink-500">
                              {actor.email}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs">
                        <span className="text-ink-500">Current plan</span>
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700 ring-1 ring-brand-200">
                          {planLabel}
                        </span>
                      </div>
                    </div>

                    <div className="p-1.5">
                      {canUpgrade ? (
                        <Link
                          href="/pricing#plans"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Upgrade Plan
                        </Link>
                      ) : null}

                      <a
                        href={`${appConsoleUrl}/workspace`}
                        target="_blank"
                        rel="noopener noreferrer"
                        role="menuitem"
                        onClick={() => setProfileOpen(false)}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-ink-700 transition hover:bg-ink-100 hover:text-ink-950"
                      >
                        <span>Open App Workspace</span>
                        <ExternalLink className="h-3.5 w-3.5 text-ink-400" />
                      </a>
                    </div>

                    <div className="border-t border-line p-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileOpen(false);
                          onSignOut();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-status-danger transition hover:bg-status-danger-soft"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Log out
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onGetStarted}
              className="cta-sheen hidden items-center gap-1.5 rounded-full bg-ink-950 px-4 py-1.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-ink-800 md:inline-flex"
            >
              Get Started <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="rounded-lg p-1.5 text-ink-700 transition hover:bg-ink-100 md:hidden"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="border-t border-line bg-surface px-5 py-3.5 md:hidden">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {siteConfig.headerNav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-ink-700 hover:bg-ink-100 hover:text-ink-950"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {actor ? (
            <div className="mt-3 flex flex-col gap-2.5 border-t border-line pt-3">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-800">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink-950">
                      {displayName}
                    </p>
                    <p className="truncate text-[11px] text-ink-500">
                      {actor.email}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700 ring-1 ring-brand-200">
                  {planLabel}
                </span>
              </div>

              {canUpgrade ? (
                <Link
                  href="/pricing#plans"
                  onClick={() => setMobileOpen(false)}
                  className="upgrade-btn-shine inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <Sparkles className="h-4 w-4" />
                  Upgrade
                </Link>
              ) : null}

              <a
                href={`${appConsoleUrl}/workspace`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-ink-950 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Open App <ArrowRight className="h-4 w-4" />
              </a>

              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onSignOut();
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-status-danger-border bg-status-danger-soft px-4 py-2 text-xs font-semibold text-status-danger"
              >
                <LogOut className="h-3.5 w-3.5" />
                Log out
              </button>
            </div>
          ) : (
            <div className="mt-3 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onGetStarted();
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-ink-950 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Get Started <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      ) : null}
    </header>
  );
}
