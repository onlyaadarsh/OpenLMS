'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  AiProviderId,
  type AiProviderDescriptor,
} from '@openlms/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AiBrandCopyPanel } from '@/components/studio/ai/AiBrandCopyPanel';
import { AiOutlineCopilotPanel } from '@/components/studio/ai/AiOutlineCopilotPanel';
import {
  AiProvidersPanel,
  type AiProviderFormEntry,
  type AiUsageLogItem,
} from '@/components/studio/ai/AiProvidersPanel';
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

export default function StudioAiPage() {
  const { tenant } = useTenantContext();

  const [loading, setLoading] = useState(true);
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
        fetch('/api/v1/ai/usage', {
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
          AI Gateway &amp; Creator Copilot
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Bring your own Gemini, OpenAI, Anthropic, or Ollama/vLLM keys with
          monthly token budgets and curriculum generation copilots.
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
        <div className="h-56 animate-pulse rounded-xl border border-border bg-muted/40" />
      ) : (
        <Tabs defaultValue="providers">
          <TabsList>
            <TabsTrigger value="providers">Providers &amp; Quotas</TabsTrigger>
            <TabsTrigger value="curriculum">Curriculum Builder</TabsTrigger>
            <TabsTrigger value="branding">Theme &amp; Copy Copilot</TabsTrigger>
          </TabsList>

          <TabsContent value="providers" className="pt-3">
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
          </TabsContent>

          <TabsContent value="curriculum" className="pt-3">
            <AiOutlineCopilotPanel onComplete={loadAll} />
          </TabsContent>

          <TabsContent value="branding" className="pt-3">
            <AiBrandCopyPanel onComplete={loadAll} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
