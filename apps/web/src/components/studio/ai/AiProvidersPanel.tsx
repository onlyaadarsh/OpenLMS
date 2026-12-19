'use client';

import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  KeyRound,
  Save,
  SlidersHorizontal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AiProviderId,
  type AiProviderDescriptor,
} from '@openlms/types';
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
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

export interface AiProviderFormEntry {
  provider: AiProviderId;
  displayLabel: string;
  model: string;
  embeddingModel: string;
  baseUrl: string;
  enabled: boolean;
  apiKey: string;
  clearApiKey?: boolean;
  hasApiKey: boolean;
  maskedApiKey?: string;
  usingPlatformFallback: boolean;
}

export interface AiUsageLogItem {
  _id: string;
  provider: string;
  model: string;
  operation: string;
  total_tokens: number;
  status: string;
  latency_ms: number;
  createdAt: string;
}

export function AiProvidersPanel({
  tenantSlug,
  enabled,
  activeProvider,
  monthlyTokenLimit,
  rateLimitPerMinute,
  monthlyTokensUsed,
  descriptors,
  providers,
  logs,
  logsPage,
  logsPageSize,
  logsTotal,
  logsTotalPages,
  loadingLogs,
  onChangeLogsPage,
  saving,
  onToggleEnabled,
  onChangeActiveProvider,
  onChangeMonthlyLimit,
  onChangeRateLimit,
  onChangeProviderEntry,
  onSave,
}: {
  tenantSlug: string;
  enabled: boolean;
  activeProvider: AiProviderId;
  monthlyTokenLimit: number;
  rateLimitPerMinute: number;
  monthlyTokensUsed: number;
  descriptors: AiProviderDescriptor[];
  providers: Record<string, AiProviderFormEntry>;
  logs: AiUsageLogItem[];
  logsPage: number;
  logsPageSize: number;
  logsTotal: number;
  logsTotalPages: number;
  loadingLogs: boolean;
  onChangeLogsPage: (page: number) => void;
  saving: boolean;
  onToggleEnabled: (next: boolean) => void;
  onChangeActiveProvider: (next: AiProviderId) => void;
  onChangeMonthlyLimit: (next: number) => void;
  onChangeRateLimit: (next: number) => void;
  onChangeProviderEntry: (provider: AiProviderId, next: AiProviderFormEntry) => void;
  onSave: () => Promise<void>;
}) {
  const [selectedTab, setSelectedTab] = useState<string>(activeProvider);
  const [governanceOpen, setGovernanceOpen] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; message: string }>
  >({});

  const activeTabValue =
    descriptors.find((d) => d.providerId === selectedTab)?.providerId ||
    descriptors[0]?.providerId ||
    activeProvider;

  const modelPlaceholderUrl = (id: AiProviderId) => {
    if (id === AiProviderId.XAI) return 'https://api.x.ai/v1';
    if (id === AiProviderId.OPENAI_COMPATIBLE) return 'http://localhost:11434/v1';
    return 'https://api.openai.com/v1';
  };

  const quotaPct = Math.min(
    100,
    Math.round((monthlyTokensUsed / Math.max(1, monthlyTokenLimit)) * 100),
  );

  const handleTest = async (provider: AiProviderId) => {
    setTestingProvider(provider);
    try {
      const res = await fetch('/api/v1/ai/config/test', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({ provider }),
      });
      const data = await res.json().catch(() => ({}));
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          ok: Boolean(data.ok),
          message: data.message || 'Connection test finished.',
        },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  const activeProviderName =
    descriptors.find((d) => d.providerId === activeProvider)?.name ||
    activeProvider.toUpperCase();

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={enabled ? 'default' : 'secondary'}>
                {enabled ? 'AI Enabled' : 'AI Disabled'}
              </Badge>
              <span className="text-sm font-medium text-foreground">
                Active: {activeProviderName}
              </span>
              <span className="text-xs text-muted-foreground">
                · {rateLimitPerMinute} req/min limit
              </span>
            </div>
            <div className="max-w-md space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Monthly Usage</span>
                <span>
                  {monthlyTokensUsed.toLocaleString()} /{' '}
                  {monthlyTokenLimit.toLocaleString()} tokens ({quotaPct}%)
                </span>
              </div>
              <Progress value={quotaPct} className="h-1.5" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Sheet open={governanceOpen} onOpenChange={setGovernanceOpen}>
              <SheetTrigger asChild>
                <Button type="button" size="sm" variant="outline">
                  <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                  Governance &amp; Quotas
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="flex flex-col sm:max-w-md">
                <SheetHeader>
                  <SheetTitle>Workspace AI Governance &amp; Quotas</SheetTitle>
                  <SheetDescription>
                    Control whether AI Copilot features are active, select the
                    active provider, and enforce token &amp; rate limits.
                  </SheetDescription>
                </SheetHeader>

                <div className="flex-1 space-y-5 overflow-y-auto py-4">
                  <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-3">
                    <div className="space-y-0.5 pr-3">
                      <p className="text-sm font-medium text-foreground">
                        Enable AI Features
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Toggle AI Study Tutor and Studio Copilot across this workspace.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={enabled ? 'default' : 'outline'}
                      onClick={() => onToggleEnabled(!enabled)}
                    >
                      {enabled ? 'Enabled' : 'Disabled'}
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Active Provider</Label>
                    <Select
                      value={activeProvider}
                      onValueChange={(value) => {
                        const next = value as AiProviderId;
                        onChangeActiveProvider(next);
                        setSelectedTab(next);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose provider" />
                      </SelectTrigger>
                      <SelectContent>
                        {descriptors.map((desc) => (
                          <SelectItem
                            key={desc.providerId}
                            value={desc.providerId}
                          >
                            {desc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Monthly Token Quota</Label>
                    <Input
                      type="number"
                      min={1000}
                      step={10000}
                      value={monthlyTokenLimit}
                      onChange={(e) =>
                        onChangeMonthlyLimit(Number(e.target.value) || 500000)
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Rate Limit (Requests / Min)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={600}
                      value={rateLimitPerMinute}
                      onChange={(e) =>
                        onChangeRateLimit(Number(e.target.value) || 30)
                      }
                    />
                  </div>

                  <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        Current Month Token Usage
                      </span>
                      <span className="text-muted-foreground">
                        {monthlyTokensUsed.toLocaleString()} /{' '}
                        {monthlyTokenLimit.toLocaleString()} ({quotaPct}%)
                      </span>
                    </div>
                    <Progress value={quotaPct} />
                  </div>
                </div>

                <SheetFooter className="border-t border-border pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setGovernanceOpen(false)}
                  >
                    Close
                  </Button>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      await onSave();
                      setGovernanceOpen(false);
                    }}
                  >
                    <Save className="mr-1.5 h-3.5 w-3.5" />
                    {saving ? 'Saving...' : 'Save Settings'}
                  </Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            <Button type="button" size="sm" disabled={saving} onClick={onSave}>
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Tabs value={activeTabValue} onValueChange={setSelectedTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1">
          {descriptors.map((desc) => {
            const entry = providers[desc.providerId];
            const isPrimary = activeProvider === desc.providerId;
            const configured = Boolean(
              entry?.hasApiKey || entry?.usingPlatformFallback,
            );
            return (
              <TabsTrigger
                key={desc.providerId}
                value={desc.providerId}
                className="flex items-center gap-1.5"
              >
                <span>{desc.name}</span>
                {isPrimary ? (
                  <span className="h-2 w-2 rounded-full bg-primary" title="Active provider" />
                ) : configured ? (
                  <span className="h-2 w-2 rounded-full bg-emerald-500" title="Configured" />
                ) : null}
              </TabsTrigger>
            );
          })}
        </TabsList>

        {descriptors.map((desc) => {
          const entry = providers[desc.providerId];
          if (!entry) return null;
          const isPrimary = activeProvider === desc.providerId;
          const testResult = testResults[desc.providerId];

          return (
            <TabsContent
              key={desc.providerId}
              value={desc.providerId}
              className="pt-3"
            >
              <Card
                className={isPrimary ? 'border-primary/40 shadow-sm' : undefined}
              >
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base">{desc.name}</CardTitle>
                      {isPrimary ? <Badge>Active</Badge> : null}
                      {entry.hasApiKey && !entry.clearApiKey ? (
                        <Badge variant="secondary">BYOK Key Saved</Badge>
                      ) : entry.usingPlatformFallback ? (
                        <Badge variant="outline">Platform Fallback Key</Badge>
                      ) : null}
                    </div>
                    <CardDescription className="mt-1">
                      {desc.description}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!isPrimary ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => onChangeActiveProvider(desc.providerId)}
                      >
                        Use as Active
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={testingProvider === desc.providerId}
                      onClick={() => handleTest(desc.providerId)}
                    >
                      <FlaskConical className="mr-1.5 h-3.5 w-3.5" />
                      {testingProvider === desc.providerId
                        ? 'Testing...'
                        : 'Test Connection'}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label>Chat / Generation Model</Label>
                      <Input
                        value={entry.model}
                        onChange={(e) =>
                          onChangeProviderEntry(desc.providerId, {
                            ...entry,
                            model: e.target.value,
                          })
                        }
                        placeholder={desc.defaultModel}
                      />
                    </div>
                    {desc.supportsEmbeddings ? (
                      <div className="space-y-1.5">
                        <Label>Embedding Model</Label>
                        <Input
                          value={entry.embeddingModel}
                          onChange={(e) =>
                            onChangeProviderEntry(desc.providerId, {
                              ...entry,
                              embeddingModel: e.target.value,
                            })
                          }
                          placeholder={desc.defaultEmbeddingModel || ''}
                        />
                      </div>
                    ) : null}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="flex items-center gap-1">
                          <KeyRound className="h-3 w-3 text-primary" />
                          BYOK API Key
                        </Label>
                        {entry.maskedApiKey && !entry.clearApiKey ? (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeProviderEntry(desc.providerId, {
                                ...entry,
                                apiKey: '',
                                clearApiKey: true,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] text-destructive hover:underline"
                          >
                            <Trash2 className="h-3 w-3" />
                            Clear ({entry.maskedApiKey})
                          </button>
                        ) : entry.clearApiKey ? (
                          <span className="text-[11px] text-muted-foreground">
                            Will remove on save
                          </span>
                        ) : null}
                      </div>
                      <Input
                        type="password"
                        value={entry.apiKey}
                        onChange={(e) =>
                          onChangeProviderEntry(desc.providerId, {
                            ...entry,
                            apiKey: e.target.value,
                            clearApiKey: false,
                          })
                        }
                        placeholder={
                          entry.maskedApiKey && !entry.clearApiKey
                            ? `Leave blank to keep (${entry.maskedApiKey})`
                            : 'Enter encrypted BYOK key'
                        }
                      />
                    </div>
                  </div>

                  {desc.supportsCustomBaseUrl ? (
                    <div className="space-y-1.5">
                      <Label>
                        Custom Endpoint Base URL
                        {desc.providerId === AiProviderId.OPENAI_COMPATIBLE
                          ? ' *'
                          : ' (Optional)'}
                      </Label>
                      <Input
                        value={entry.baseUrl}
                        onChange={(e) =>
                          onChangeProviderEntry(desc.providerId, {
                            ...entry,
                            baseUrl: e.target.value,
                          })
                        }
                        placeholder={modelPlaceholderUrl(desc.providerId)}
                      />
                    </div>
                  ) : null}

                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={isPrimary || entry.enabled}
                      disabled={isPrimary}
                      onChange={(e) =>
                        onChangeProviderEntry(desc.providerId, {
                          ...entry,
                          enabled: e.target.checked,
                        })
                      }
                    />
                    Keep {desc.name} enabled for fallback or connection testing
                  </label>

                  {testResult ? (
                    <p
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                        testResult.ok ? 'text-emerald-600' : 'text-destructive'
                      }`}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <XCircle className="h-4 w-4" />
                      )}
                      {testResult.message}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </TabsContent>
          );
        })}
      </Tabs>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-primary" />
            Recent AI Invocation Logs
          </CardTitle>
          {logsTotal > 0 ? (
            <span className="text-xs text-muted-foreground">
              Showing {(logsPage - 1) * logsPageSize + 1}–
              {Math.min(logsPage * logsPageSize, logsTotal)} of {logsTotal}
            </span>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {loadingLogs
                ? 'Loading AI invocation logs...'
                : 'No AI requests logged in this workspace yet.'}
            </p>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div
                  key={log._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground">
                      {log.operation}
                    </span>{' '}
                    · <span className="uppercase">{log.provider}</span> (
                    {log.model})
                    {log.createdAt ? (
                      <span className="ml-2 text-muted-foreground">
                        · {new Date(log.createdAt).toLocaleString()}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <span>{log.total_tokens} tokens</span>
                    <span>{log.latency_ms}ms</span>
                    <Badge
                      variant={log.status === 'success' ? 'secondary' : 'outline'}
                    >
                      {log.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}

          {logsTotalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-border pt-3">
              <p className="text-xs text-muted-foreground">
                Page {logsPage} of {logsTotalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingLogs || logsPage <= 1}
                  onClick={() => onChangeLogsPage(Math.max(1, logsPage - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingLogs || logsPage >= logsTotalPages}
                  onClick={() =>
                    onChangeLogsPage(Math.min(logsTotalPages, logsPage + 1))
                  }
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
