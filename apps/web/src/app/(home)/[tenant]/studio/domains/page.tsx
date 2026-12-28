'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Lock } from 'lucide-react';
import {
  CustomDomainsPanel,
  type StudioDomainRecord,
} from '@/components/studio/settings/CustomDomainsPanel';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';
import { useTenantUsage } from '@/lib/client/tenant-usage';

export default function StudioDomainsPage() {
  const { tenant } = useTenantContext();
  const {
    customDomainsEnabled: usageCustomDomainsEnabled,
    customDomainsAllowed,
    enforced: saasPlansEnabled,
    planLabel,
  } = useTenantUsage(tenant.slug);
  const [domains, setDomains] = useState<StudioDomainRecord[]>([]);
  const [cnameTarget, setCnameTarget] = useState('');
  const [txtRecordPrefix, setTxtRecordPrefix] = useState('classroot');
  const [baseDomain, setBaseDomain] = useState('');
  const [detailsDomainsEnabled, setDetailsDomainsEnabled] = useState<
    boolean | null
  >(null);
  const [vercelEdgeRoutingEnabled, setVercelEdgeRoutingEnabled] =
    useState(false);
  const [providerMode, setProviderMode] = useState<
    'standard' | 'cloudflare' | 'vercel'
  >('standard');
  const [loading, setLoading] = useState(true);

  const loadDomains = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/tenants/current', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.domains) setDomains(data.domains);
      if (data?.cnameTarget) setCnameTarget(data.cnameTarget);
      if (data?.txtRecordPrefix) setTxtRecordPrefix(data.txtRecordPrefix);
      if (data?.baseDomain) setBaseDomain(data.baseDomain);
      if (typeof data?.customDomainsEnabled === 'boolean') {
        setDetailsDomainsEnabled(data.customDomainsEnabled);
      }
      if (typeof data?.vercelEdgeRoutingEnabled === 'boolean') {
        setVercelEdgeRoutingEnabled(data.vercelEdgeRoutingEnabled);
      }
      if (
        data?.providerMode === 'vercel' ||
        data?.providerMode === 'cloudflare' ||
        data?.providerMode === 'standard'
      ) {
        setProviderMode(data.providerMode);
      }
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadDomains();
  }, [loadDomains]);

  const effectiveDomainsEnabled =
    detailsDomainsEnabled !== null
      ? detailsDomainsEnabled
      : usageCustomDomainsEnabled;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
          <Globe className="h-6 w-6 text-primary" />
          Domains &amp; DNS Routing
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect custom academy domains, verify DNS records, manage primary
          hosts, and view active routing status.
        </p>
      </div>

      {loading && domains.length === 0 ? (
        <StudioPageSkeleton variant="form" />
      ) : !effectiveDomainsEnabled ? (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-muted-foreground" />
              Custom Domains Disabled
            </CardTitle>
            <CardDescription>
              Custom domain management is disabled in this environment (
              <code>CUSTOM_DOMAINS_ENABLED=false</code>). Learners access your
              academy on its primary path or subdomain (
              <code>{baseDomain ? `${tenant.slug}.${baseDomain}` : tenant.host}</code>
              ).
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <CustomDomainsPanel
          tenantSlug={tenant.slug}
          domains={domains}
          cnameTarget={cnameTarget}
          txtRecordPrefix={txtRecordPrefix}
          baseDomain={baseDomain}
          providerMode={providerMode}
          planLabel={planLabel}
          saasPlansEnabled={saasPlansEnabled}
          vercelEdgeRoutingEnabled={vercelEdgeRoutingEnabled}
          customDomainsAllowed={customDomainsAllowed}
          onReload={loadDomains}
        />
      )}
    </div>
  );
}
