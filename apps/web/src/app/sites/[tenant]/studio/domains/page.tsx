'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import {
  CustomDomainsPanel,
  type StudioDomainRecord,
} from '@/components/studio/settings/CustomDomainsPanel';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

export default function StudioDomainsPage() {
  const { tenant } = useTenantContext();
  const [domains, setDomains] = useState<StudioDomainRecord[]>([]);
  const [cnameTarget, setCnameTarget] = useState('');
  const [providerMode, setProviderMode] = useState<'caddy' | 'vercel'>('caddy');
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
      if (data?.providerMode === 'vercel' || data?.providerMode === 'caddy') {
        setProviderMode(data.providerMode);
      }
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadDomains();
  }, [loadDomains]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
          <Globe className="h-6 w-6 text-primary" />
          Domains &amp; DNS Routing
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect custom academy domains, verify DNS records, manage primary
          hosts, and review automated TLS provisioning.
        </p>
      </div>

      {loading && domains.length === 0 ? (
        <StudioPageSkeleton variant="form" />
      ) : (
        <CustomDomainsPanel
          tenantSlug={tenant.slug}
          domains={domains}
          cnameTarget={cnameTarget}
          providerMode={providerMode}
          onReload={loadDomains}
        />
      )}
    </div>
  );
}
