'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Globe,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

export interface StudioDomainExternalChallenge {
  type: string;
  host: string;
  value: string;
  reason?: string;
}

export interface StudioDomainRecord {
  _id: string;
  host: string;
  type: 'subdomain' | 'custom';
  is_primary: boolean;
  verification_token?: string;
  dns_verified: boolean;
  ssl_status: string;
  cname_target?: string;
  external_challenges?: StudioDomainExternalChallenge[];
}

export function CustomDomainsPanel({
  tenantSlug,
  domains,
  cnameTarget,
  txtRecordPrefix = 'openlms',
  baseDomain,
  providerMode = 'standard',
  planLabel,
  saasPlansEnabled = false,
  vercelEdgeRoutingEnabled = false,
  customDomainsAllowed = true,
  onReload,
}: {
  tenantSlug: string;
  domains: StudioDomainRecord[];
  cnameTarget: string;
  txtRecordPrefix?: string;
  baseDomain?: string;
  providerMode?: 'standard' | 'cloudflare' | 'vercel';
  planLabel?: string | null;
  saasPlansEnabled?: boolean;
  vercelEdgeRoutingEnabled?: boolean;
  customDomainsAllowed?: boolean;
  onReload: () => Promise<void>;
}) {
  const [newHost, setNewHost] = useState('');
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKeys, setCopiedKeys] = useState<Set<string>>(() => new Set());

  const activeCustomDomain = domains.find(
    (d) =>
      d.type === 'custom' && d.dns_verified && d.ssl_status === 'active',
  );
  const hasActiveCustomDomain = Boolean(activeCustomDomain);
  const addDisabled =
    !customDomainsAllowed || hasActiveCustomDomain || adding;

  const getDomainTxtPrefix = (domain: StudioDomainRecord) => {
    const match = /^([a-z0-9-]+)-verify=/i.exec(
      String(domain.verification_token || '').trim(),
    );
    return match?.[1]?.toLowerCase() || txtRecordPrefix;
  };

  const handleCopy = async (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text).catch(() => undefined);
      setCopiedKeys((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
    }
  };

  const clearCopiedForDomain = (domainId: string) => {
    setCopiedKeys((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set(prev);
      for (const key of Array.from(next)) {
        if (
          key === `cname-${domainId}` ||
          key === `txt-${domainId}` ||
          key.startsWith(`ext-${domainId}-`)
        ) {
          next.delete(key);
        }
      }
      return next;
    });
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setAdding(true);

    try {
      const res = await fetch('/api/v1/tenants/current/domains', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          host: newHost.trim().toLowerCase(),
          isPrimary: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to register custom domain.');
        return;
      }
      setNewHost('');
      setMessage(
        `Registered ${data.domain?.host}. Add the CNAME and TXT records below, then click Verify DNS.`,
      );
      await onReload();
    } finally {
      setAdding(false);
    }
  };

  const handleVerify = async (domainId: string) => {
    clearCopiedForDomain(domainId);
    setBusyId(domainId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/v1/tenants/current/domains/${domainId}/verify`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildTenantClientHeaders(tenantSlug),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'DNS TXT verification failed.');
        return;
      }
      setMessage(`DNS verified! SSL status active for ${data.domain?.host}.`);
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  const handleSetPrimary = async (domainId: string) => {
    setBusyId(domainId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/v1/tenants/current/domains/${domainId}/primary`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildTenantClientHeaders(tenantSlug),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to set primary domain.');
        return;
      }
      setMessage(`Updated primary domain to ${data.primaryDomain?.host}.`);
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (domainId: string) => {
    clearCopiedForDomain(domainId);
    setBusyId(domainId);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/tenants/current/domains/${domainId}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to delete domain.');
        return;
      }
      setMessage('Removed custom domain.');
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">
              White-Label Custom Domains &amp; DNS
            </CardTitle>
          </div>
          <CardDescription>
            Connect your own academy domain (for example{' '}
            <code>learn.yourcompany.com</code>) with CNAME routing and TXT
            ownership verification.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleAddDomain} className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[220px]">
              <Label htmlFor="customDomainInput" className="sr-only">
                Custom Domain Hostname
              </Label>
              <Input
                id="customDomainInput"
                required
                disabled={addDisabled}
                value={newHost}
                onChange={(e) => setNewHost(e.target.value)}
                placeholder="learn.yourcompany.com"
              />
            </div>
            <Button
              type="submit"
              disabled={addDisabled}
              title={
                !customDomainsAllowed
                  ? 'Upgrade to Starter, Pro, or Scale to connect custom domains.'
                  : hasActiveCustomDomain
                    ? `Only one active custom domain is allowed (${activeCustomDomain?.host} is active).`
                    : undefined
              }
            >
              <Plus className="mr-1.5 h-4 w-4" />
              {adding
                ? 'Adding...'
                : !customDomainsAllowed
                  ? 'Upgrade Required'
                  : hasActiveCustomDomain
                    ? 'Domain Limit Reached'
                    : 'Add Custom Domain'}
            </Button>
          </form>

          {hasActiveCustomDomain && activeCustomDomain ? (
            <p className="flex items-center gap-1.5 rounded-md border border-border/80 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>
                One active custom domain is allowed per academy.{' '}
                <code className="font-mono text-foreground">
                  {activeCustomDomain.host}
                </code>{' '}
                is currently active—remove it before adding another custom domain.
              </span>
            </p>
          ) : null}

          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          {message ? (
            <p className="flex items-center gap-1.5 text-xs text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {message}
            </p>
          ) : null}

          <div className="space-y-3">
            {domains.map((domain) => (
              <div
                key={domain._id}
                className="space-y-3 rounded-lg border border-border p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {domain.host}
                    </span>
                    <Badge variant="outline" className="uppercase">
                      {domain.type}
                    </Badge>
                    {domain.is_primary ? (
                      <Badge variant="default">Primary</Badge>
                    ) : null}
                    <Badge
                      variant={domain.dns_verified ? 'outline' : 'outline'}
                      className={
                        domain.dns_verified
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : undefined
                      }
                    >
                      {domain.dns_verified ? 'DNS Verified' : 'Pending DNS'}
                    </Badge>
                    <Badge
                      variant={domain.ssl_status === 'active' ? 'outline' : 'muted'}
                      className={
                        domain.ssl_status === 'active'
                          ? 'border-emerald-500/40 bg-emerald-500/15 font-medium text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : undefined
                      }
                    >
                      {domain.ssl_status === 'active' ? (
                        <ShieldCheck className="mr-1 h-3 w-3" />
                      ) : null}
                      SSL: {domain.ssl_status}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!domain.dns_verified ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyId === domain._id}
                        onClick={() => handleVerify(domain._id)}
                      >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        Verify DNS
                      </Button>
                    ) : null}

                    {domain.dns_verified && !domain.is_primary ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === domain._id}
                        onClick={() => handleSetPrimary(domain._id)}
                      >
                        <Star className="mr-1.5 h-3.5 w-3.5" />
                        Set Primary
                      </Button>
                    ) : null}

                    {domain.type === 'custom' && !domain.is_primary ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        disabled={busyId === domain._id}
                        onClick={() => handleDelete(domain._id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>

                {domain.type === 'custom' && !domain.dns_verified ? (
                  <div className="grid gap-3 rounded-md border border-border/70 bg-muted/30 p-3 text-xs sm:grid-cols-2">
                    <div>
                      <p className="font-semibold text-foreground">
                        1. Add CNAME Record
                      </p>
                      <p className="mt-1 text-muted-foreground">
                        Host: <code>{domain.host}</code>
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span>Target:</span>
                        <code className="font-mono">
                          {domain.cname_target || cnameTarget}
                        </code>
                        <span className="inline-flex shrink-0 items-center gap-1">
                          {copiedKeys.has(`cname-${domain._id}`) ? (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              Copied
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                `cname-${domain._id}`,
                                domain.cname_target || cnameTarget,
                              )
                            }
                            aria-label="Copy CNAME target"
                            className="text-primary hover:opacity-80"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </span>
                      </div>
                    </div>

                    {domain.verification_token ? (
                      <div>
                        <p className="font-semibold text-foreground">
                          2. Add TXT Ownership Record
                        </p>
                        <p className="mt-1 text-muted-foreground">
                          Host:{' '}
                          <code>
                            _{getDomainTxtPrefix(domain)}.{domain.host}
                          </code>
                        </p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <code className="truncate font-mono">
                            {domain.verification_token}
                          </code>
                          <span className="inline-flex shrink-0 items-center gap-1">
                            {copiedKeys.has(`txt-${domain._id}`) ? (
                              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                Copied
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  `txt-${domain._id}`,
                                  domain.verification_token!,
                                )
                              }
                              aria-label="Copy TXT ownership token"
                              className="text-primary hover:opacity-80"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {domain.external_challenges?.length ? (
                      <div className="space-y-2 border-t border-border/60 pt-2 sm:col-span-2">
                        <p className="font-semibold text-foreground">
                          3. Add Vercel Verification Challenge
                        </p>
                        {domain.external_challenges.map((challenge, idx) => (
                          <div
                            key={`${challenge.host}-${idx}`}
                            className="space-y-0.5 rounded border border-border/50 bg-background/60 p-2"
                          >
                            <p className="text-muted-foreground">
                              {challenge.type} Host:{' '}
                              <code>{challenge.host}</code>
                            </p>
                            <div className="flex items-center gap-1.5">
                              <code className="truncate font-mono">
                                {challenge.value}
                              </code>
                              <span className="inline-flex shrink-0 items-center gap-1">
                                {copiedKeys.has(`ext-${domain._id}-${idx}`) ? (
                                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Copied
                                  </span>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy(
                                      `ext-${domain._id}-${idx}`,
                                      challenge.value,
                                    )
                                  }
                                  aria-label="Copy challenge value"
                                  className="text-primary hover:opacity-80"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <CardTitle className="text-base">
                {providerMode === 'vercel'
                  ? 'Vercel Edge Domains & Automated SSL'
                  : providerMode === 'cloudflare'
                    ? 'Automated Custom Domain SSL & DNS Notes'
                    : 'How Custom Domains & Edge Routing Work'}
              </CardTitle>
            </div>
            <Badge variant={providerMode === 'vercel' ? 'default' : 'secondary'}>
              {providerMode === 'vercel'
                ? 'Vercel Edge Active'
                : providerMode === 'cloudflare'
                  ? 'Cloudflare SSL Active'
                  : 'Standard DNS Routing'}
            </Badge>
          </div>
          <CardDescription>
            {providerMode === 'vercel'
              ? `Your ${planLabel || 'current'} plan has Vercel Edge routing enabled—your academy subdomain and custom domains automatically sync to Vercel Edge with managed HTTPS.`
              : `Point custom domains to ${cnameTarget || 'the configured CNAME target'} and verify ownership via TXT before promoting a domain to primary.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
          <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/25 p-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <ul className="list-disc space-y-1.5 pl-4">
              <li>
                <strong>Fallback Subdomain:</strong> Your academy always remains
                accessible at{' '}
                <code className="font-mono text-foreground">
                  {baseDomain ? `${tenantSlug}.${baseDomain}` : tenantSlug}
                </code>{' '}
                even after adding a custom domain.
              </li>
              <li>
                <strong>DNS Configuration:</strong> In your domain registrar (Cloudflare,
                GoDaddy, Namecheap, Route53), create a <strong>CNAME</strong>{' '}
                pointing to{' '}
                <code className="font-mono text-foreground">{cnameTarget}</code>{' '}
                and add the{' '}
                <code className="font-mono">_{txtRecordPrefix}</code>{' '}
                <strong>TXT</strong> record shown above, then click{' '}
                <strong>Verify DNS</strong>.
              </li>
              <li>
                <strong>Edge Routing Policy:</strong>{' '}
                {providerMode === 'vercel'
                  ? 'Global Vercel Edge CDN delivery and automated Edge TLS certificates are active for your workspace.'
                  : saasPlansEnabled && vercelEdgeRoutingEnabled
                    ? 'Your current plan uses standard CNAME routing. Upgrading to a plan with Edge Hosting (Pro or Platinum) automatically enables global Vercel Edge routing.'
                    : 'Your deployment uses direct server CNAME routing with automated HTTPS certificates once DNS verification passes.'}
              </li>
              <li>
                <strong>Set Primary:</strong> After DNS verification passes (
                <code className="font-mono">DNS Verified</code>), click{' '}
                <strong>Set Primary</strong> so storefront links, certificates, and
                white-label emails use your custom domain.
              </li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
