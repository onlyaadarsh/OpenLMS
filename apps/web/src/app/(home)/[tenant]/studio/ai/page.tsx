'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  AiProviderId,
  type AiProviderDescriptor,
} from '@openlms/types';
import {
  AiProvidersPanel,
  type AiProviderFormEntry,
  type AiUsageLogItem,
} from '@/components/studio/ai/AiProvidersPanel';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

function buildProviderState(
  desc: AiProviderDescriptor,
  saved?: Record<string, any>,
): AiProviderFormEntry {
  return {
    provider: desc.providerId,
    displayLabel: saved?.displayLabel || desc.name,
    model: saved?.model || desc.defaultModel,
    embeddingModel: saved?.embeddingModel || desc.defaultEmbeddingModel || '',
    baseUrl: saved?.baseUrl || '',
    enabled: Boolean(saved?.enabled),
    apiKey: '',
    hasApiKey: Boolean(saved?.hasApiKey),
    maskedApiKey: saved?.maskedApiKey,
    usingPlatformFallback: Boolean(saved?.usingPlatformFallback),
  };
}

const AI_LOGS_PAGE_SIZE = 10;

export default function StudioAiPage() {
  const { tenant } = useTenantContext();

  const [loading, setLoading] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [activeProvider, setActiveProvider] = useState<AiProviderId>(
    AiProviderId.GEMINI,
  );
  const [monthlyTokenLimit, setMonthlyTokenLimit] = useState(500_000);
  const [rateLimitPerMinute, setRateLimitPerMinute] = useState(30);
  const [monthlyTokensUsed, setMonthlyTokensUsed] = useState(0);
  const [descriptors, setDescriptors] = useState<AiProviderDescriptor[]>([]);
  const [providers, setProviders] = useState<
    Record<string, AiProviderFormEntry>
  >({});
  const [logs, setLogs] = useState<AiUsageLogItem[]>([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsTotalPages, setLogsTotalPages] = useState(1);

  const fetchUsagePage = useCallback(
    async (page: number) => {
      const headers = buildTenantClientHeaders(tenant.slug);
      setLoadingLogs(true);
      try {
        const usageRes = await fetch(
          `/api/v1/ai/usage?page=${page}&limit=${AI_LOGS_PAGE_SIZE}`,
          {
            credentials: 'include',
            headers,
            cache: 'no-store',
          },
        );
        if (!usageRes.ok) return;
        const usageData = await usageRes.json().catch(() => null);
        if (usageData) {
          setMonthlyTokensUsed(Number(usageData.monthlyTokensUsed || 0));
          setLogs(Array.isArray(usageData.logs) ? usageData.logs : []);
          const p = usageData.pagination;
          if (p) {
            setLogsPage(Number(p.page || page));
            setLogsTotal(Number(p.total || 0));
            setLogsTotalPages(Math.max(1, Number(p.totalPages || 1)));
          }
        }
      } finally {
        setLoadingLogs(false);
      }
    },
    [tenant.slug],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const [configRes, usageRes] = await Promise.all([
        fetch('/api/v1/ai/config', {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
        fetch(`/api/v1/ai/usage?page=1&limit=${AI_LOGS_PAGE_SIZE}`, {
          credentials: 'include',
          headers,
          cache: 'no-store',
        }),
      ]);

      const configData = await configRes.json().catch(() => null);
      if (!configRes.ok || !configData) {
        throw new Error(configData?.message || 'Unable to load AI settings.');
      }

      const list: AiProviderDescriptor[] = configData.descriptors || [];
      setDescriptors(list);
      setEnabled(Boolean(configData.enabled));
      setActiveProvider(configData.activeProvider || AiProviderId.GEMINI);
      setMonthlyTokenLimit(Number(configData.monthlyTokenLimit || 500_000));
      setRateLimitPerMinute(Number(configData.rateLimitPerMinute || 30));

      const savedMap = new Map<string, Record<string, any>>(
        (configData.providers || []).map((p: any) => [p.provider, p]),
      );

      const nextForms: Record<string, AiProviderFormEntry> = {};
      for (const desc of list) {
        nextForms[desc.providerId] = buildProviderState(
          desc,
          savedMap.get(desc.providerId),
        );
      }
      setProviders(nextForms);

      if (usageRes.ok) {
        const usageData = await usageRes.json().catch(() => null);
        if (usageData) {
          setMonthlyTokensUsed(Number(usageData.monthlyTokensUsed || 0));
          setLogs(Array.isArray(usageData.logs) ? usageData.logs : []);
          const p = usageData.pagination;
          if (p) {
            setLogsPage(Number(p.page || 1));
            setLogsTotal(Number(p.total || 0));
            setLogsTotalPages(Math.max(1, Number(p.totalPages || 1)));
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load AI data.');
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setStatusMessage(null);

    try {
      const payloadProviders = descriptors.map((desc) => {
        const form = providers[desc.providerId] || buildProviderState(desc);
        return {
          provider: desc.providerId,
          displayLabel: form.displayLabel || desc.name,
          model: form.model || desc.defaultModel,
          embeddingModel: form.embeddingModel || undefined,
          baseUrl: form.baseUrl.trim() || undefined,
          enabled: desc.providerId === activeProvider || form.enabled,
          apiKey: form.apiKey.trim() || undefined,
          clearApiKey: form.clearApiKey || undefined,
        };
      });

      const res = await fetch('/api/v1/ai/config', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          enabled,
          activeProvider,
          monthlyTokenLimit,
          rateLimitPerMinute,
          providers: payloadProviders,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to save AI configuration.');
        return;
      }

      setStatusMessage(
        'AI Gateway settings saved with AES-256-GCM BYOK encryption.',
      );
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
          <Sparkles className="h-6 w-6 text-primary" />
          AI Providers &amp; Quotas
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure Gemini, OpenAI, Anthropic, xAI (Grok), or Ollama/vLLM keys
          with workspace token budgets and rate limits.
        </p>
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
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700">
          {statusMessage}
        </div>
      ) : null}

      {loading ? (
        <StudioPageSkeleton variant="tabs" />
      ) : (
        <AiProvidersPanel
          tenantSlug={tenant.slug}
          enabled={enabled}
          activeProvider={activeProvider}
          monthlyTokenLimit={monthlyTokenLimit}
          rateLimitPerMinute={rateLimitPerMinute}
          monthlyTokensUsed={monthlyTokensUsed}
          descriptors={descriptors}
          providers={providers}
          logs={logs}
          logsPage={logsPage}
          logsPageSize={AI_LOGS_PAGE_SIZE}
          logsTotal={logsTotal}
          logsTotalPages={logsTotalPages}
          loadingLogs={loadingLogs}
          onChangeLogsPage={(nextPage) => void fetchUsagePage(nextPage)}
          saving={saving}
          onToggleEnabled={setEnabled}
          onChangeActiveProvider={setActiveProvider}
          onChangeMonthlyLimit={setMonthlyTokenLimit}
          onChangeRateLimit={setRateLimitPerMinute}
          onChangeProviderEntry={(providerId, next) =>
            setProviders((prev) => ({ ...prev, [providerId]: next }))
          }
          onSave={handleSave}
        />
      )}
    </div>
  );
}
