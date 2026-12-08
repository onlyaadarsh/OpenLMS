'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Monitor,
  Rocket,
  Save,
  Smartphone,
} from 'lucide-react';
import type { ThemeConfig } from '@openlms/types';
import { validateThemeContrast } from '@openlms/theme';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { ContrastPanel } from '@/components/studio/ContrastPanel';
import { ThemeTokensEditor } from '@/components/studio/ThemeTokensEditor';
import { LayoutBlocksEditor } from '@/components/studio/LayoutBlocksEditor';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { CopyDictionaryEditor } from '@/components/studio/CopyDictionaryEditor';
import { AiBrandCopyPanel } from '@/components/studio/ai/AiBrandCopyPanel';
import {
  ThemeHistoryEntry,
  ThemeHistoryPanel,
} from '@/components/studio/ThemeHistoryPanel';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

export default function StudioThemeCustomizerPage() {
  const { tenant, theme: publishedTheme, basePath } = useTenantContext();
  const [draft, setDraft] = useState<ThemeConfig>(publishedTheme);
  const [history, setHistory] = useState<ThemeHistoryEntry[]>([]);
  const [previewColorMode, setPreviewColorMode] = useState<'light' | 'dark'>(
    'light',
  );
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackVersion, setRollingBackVersion] = useState<number | null>(
    null,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const previewSrc = `${withBasePath(basePath, '/')}?preview=1`;

  const pushPreview = useCallback(
    (nextTheme: ThemeConfig, mode: 'light' | 'dark') => {
      const target = iframeRef.current?.contentWindow;
      if (!target) return;
      target.postMessage(
        {
          type: 'OPENLMS_THEME_PREVIEW',
          theme: nextTheme,
          previewMode: mode,
        },
        window.location.origin,
      );
    },
    [],
  );

  useEffect(() => {
    pushPreview(draft, previewColorMode);
  }, [draft, previewColorMode, pushPreview]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'OPENLMS_PREVIEW_READY') {
        pushPreview(draft, previewColorMode);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [draft, previewColorMode, pushPreview]);

  const loadStudioState = useCallback(async () => {
    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const [draftRes, historyRes] = await Promise.all([
        fetch('/api/v1/themes/draft', { credentials: 'include', headers }),
        fetch('/api/v1/themes/history', { credentials: 'include', headers }),
      ]);

      if (draftRes.ok) {
        const data = await draftRes.json();
        if (data.theme) setDraft(data.theme);
      }

      if (historyRes.ok) {
        const historyData = await historyRes.json();
        if (Array.isArray(historyData)) setHistory(historyData);
      }
    } finally {
      setInitialLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadStudioState();
  }, [loadStudioState]);

  const handleSaveDraft = async () => {
    setError(null);
    setStatusMessage(null);
    setSaving(true);
    try {
      const res = await fetch('/api/v1/themes/draft', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify(draft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to save draft theme.');
        return;
      }
      setDraft(data.theme);
      setStatusMessage('Draft saved cleanly.');
      await loadStudioState();
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (autoFixContrast = false) => {
    setError(null);
    setStatusMessage(null);
    setPublishing(true);
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...buildTenantClientHeaders(tenant.slug),
      };

      const saveRes = await fetch('/api/v1/themes/draft', {
        method: 'PUT',
        credentials: 'include',
        headers,
        body: JSON.stringify(draft),
      });
      if (!saveRes.ok) {
        const errData = await saveRes.json().catch(() => ({}));
        setError(errData.message || 'Validation failed before publishing.');
        return;
      }

      const publishRes = await fetch('/api/v1/themes/publish', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ autoFixContrast }),
      });

      const publishData = await publishRes.json().catch(() => ({}));
      if (!publishRes.ok) {
        setError(
          publishData.message ||
            'Failed to publish theme. Review contrast errors.',
        );
        return;
      }

      if (publishData.theme) setDraft(publishData.theme);
      await fetch('/api/revalidate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: tenant.slug, host: tenant.host }),
      }).catch(() => undefined);

      setStatusMessage(
        `Published theme v${publishData.theme?.version ?? ''} live!`,
      );
      await loadStudioState();
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (version: number) => {
    setError(null);
    setStatusMessage(null);
    setRollingBackVersion(version);
    try {
      const res = await fetch(`/api/v1/themes/rollback/${version}`, {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || `Rollback to v${version} failed.`);
        return;
      }
      if (data.theme) setDraft(data.theme);
      setStatusMessage(`Restored snapshot from v${version} as live theme.`);
      await loadStudioState();
    } finally {
      setRollingBackVersion(null);
    }
  };

  if (initialLoading) {
    return <StudioPageSkeleton variant="split" />;
  }

  const contrastSummary = validateThemeContrast(draft);

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold text-foreground">
              Brand &amp; Theme Customizer
            </h1>
            <Badge variant="outline">
              {draft.status === 'published'
                ? `Live v${draft.version}`
                : `Draft v${draft.version}`}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Customize colors, fonts, landing blocks, player layout, and copy
            without code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setViewport((v) => (v === 'desktop' ? 'mobile' : 'desktop'))
            }
          >
            {viewport === 'desktop' ? (
              <>
                <Monitor className="h-4 w-4" /> Desktop
              </>
            ) : (
              <>
                <Smartphone className="h-4 w-4" /> Mobile
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={handleSaveDraft}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Draft'}
          </Button>

          {!contrastSummary.valid ? (
            <Button
              type="button"
              size="sm"
              disabled={publishing}
              onClick={() => handlePublish(true)}
            >
              <Rocket className="h-4 w-4" />
              {publishing ? 'Publishing...' : 'Auto-Fix & Publish'}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={publishing}
              onClick={() => handlePublish(false)}
            >
              <Rocket className="h-4 w-4" />
              {publishing ? 'Publishing...' : 'Publish Live'}
            </Button>
          )}
        </div>
      </div>

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-primary/10 px-4 py-2.5 text-sm text-foreground">
          <CheckCircle2 className="h-4 w-4 text-primary" />
          {statusMessage}
        </div>
      ) : null}

      {error ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-5">
          <ContrastPanel theme={draft} onChange={setDraft} />

          <div className="rounded-xl border border-border bg-card p-4">
            <Tabs defaultValue="tokens">
              <TabsList className="grid w-full grid-cols-5">
                <TabsTrigger value="tokens">Theme</TabsTrigger>
                <TabsTrigger value="layout">Layout</TabsTrigger>
                <TabsTrigger value="copy">Copy</TabsTrigger>
                <TabsTrigger value="copilot">AI Copilot</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>

              <TabsContent value="tokens" className="pt-2">
                <ThemeTokensEditor
                  theme={draft}
                  activeColorMode={previewColorMode}
                  onColorModeChange={setPreviewColorMode}
                  onChange={setDraft}
                />
              </TabsContent>

              <TabsContent value="layout" className="pt-2">
                <LayoutBlocksEditor theme={draft} onChange={setDraft} />
              </TabsContent>

              <TabsContent value="copy" className="pt-2">
                <CopyDictionaryEditor theme={draft} onChange={setDraft} />
              </TabsContent>

              <TabsContent value="copilot" className="pt-2">
                <AiBrandCopyPanel onComplete={loadStudioState} />
              </TabsContent>

              <TabsContent value="history" className="pt-2">
                <ThemeHistoryPanel
                  entries={history}
                  onRollback={handleRollback}
                  rollingBackVersion={rollingBackVersion}
                />
              </TabsContent>
            </Tabs>
          </div>
        </div>

        <div className="xl:col-span-7">
          <div className="sticky top-6 rounded-xl border border-border bg-muted/40 p-3">
            <div className="mb-2 flex items-center justify-between px-1 text-xs text-muted-foreground">
              <span>Live Storefront Preview ({previewColorMode} mode)</span>
              <span className="font-mono">{previewSrc}</span>
            </div>
            <div className="flex justify-center">
              <iframe
                ref={iframeRef}
                title="OpenLMS Live Theme Preview"
                src={previewSrc}
                className={`h-[74vh] rounded-lg border border-border bg-background transition-all ${
                  viewport === 'mobile' ? 'w-[390px]' : 'w-full'
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
