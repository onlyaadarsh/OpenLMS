'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileArchive,
  KeyRound,
  Plug,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { ApiKeyScope, WebhookEventType } from '@openlms/types';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

interface WebhookEndpointItem {
  id: string;
  name: string;
  url: string;
  events: WebhookEventType[];
  enabled: boolean;
  description?: string;
  maskedSecret: string;
  createdAt?: string;
}

interface WebhookDeliveryItem {
  id: string;
  endpointName: string;
  targetUrl: string;
  event: string;
  deliveryId: string;
  status: string;
  httpStatus?: number;
  latencyMs: number;
  errorMessage?: string;
  createdAt?: string;
}

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  revoked: boolean;
  expiresAt?: string;
  lastUsedAt?: string;
  createdAt?: string;
}

interface ManagedCourseOption {
  _id: string;
  title: string;
  slug: string;
  status: string;
  total_lessons?: number;
}

interface XapiStatementItem {
  id: string;
  statementId: string;
  actorLabel: string;
  verbId: string;
  verbLabel?: string;
  objectId: string;
  createdAt?: string;
}

const AVAILABLE_WEBHOOK_EVENTS: Array<{ value: WebhookEventType; label: string }> = [
  { value: WebhookEventType.ENROLLMENT_CREATED, label: 'enrollment.created' },
  { value: WebhookEventType.COURSE_COMPLETED, label: 'course.completed' },
  { value: WebhookEventType.CERTIFICATE_ISSUED, label: 'certificate.issued' },
];

const AVAILABLE_API_SCOPES: Array<{ value: ApiKeyScope; label: string }> = [
  { value: ApiKeyScope.COURSES_READ, label: 'courses:read' },
  { value: ApiKeyScope.ENROLLMENTS_READ, label: 'enrollments:read' },
  { value: ApiKeyScope.XAPI_WRITE, label: 'xapi:write' },
];

const SAMPLE_SCORM_MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="SAMPLE-SCORM" version="1.2">
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>Imported Workplace Safety</title>
      <item identifier="SCO-1" identifierref="RES-1">
        <title>1. Safety Fundamentals</title>
      </item>
      <item identifier="SCO-2" identifierref="RES-2">
        <title>2. Incident Reporting Checklist</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" href="lessons/safety.html"/>
    <resource identifier="RES-2" href="lessons/checklist.html"/>
  </resources>
</manifest>`;

export default function StudioIntegrationsPage() {
  const { tenant, basePath } = useTenantContext();
  const headers = useMemo(
    () => buildTenantClientHeaders(tenant.slug),
    [tenant.slug],
  );

  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [endpoints, setEndpoints] = useState<WebhookEndpointItem[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryItem[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [courses, setCourses] = useState<ManagedCourseOption[]>([]);
  const [xapiStatements, setXapiStatements] = useState<XapiStatementItem[]>([]);

  // Webhook creation state
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<WebhookEventType[]>([
    WebhookEventType.ENROLLMENT_CREATED,
    WebhookEventType.COURSE_COMPLETED,
    WebhookEventType.CERTIFICATE_ISSUED,
  ]);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  // API key creation state
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState<ApiKeyScope[]>([
    ApiKeyScope.COURSES_READ,
  ]);
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);

  // SCORM & Embed state
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [manifestXml, setManifestXml] = useState(SAMPLE_SCORM_MANIFEST);
  const [scormTitleOverride, setScormTitleOverride] = useState('');
  const [importingScorm, setImportingScorm] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [whRes, dlvRes, keyRes, crsRes, xapiRes] = await Promise.all([
        fetch('/api/v1/integrations/webhooks', { credentials: 'include', headers }),
        fetch('/api/v1/integrations/webhooks/deliveries', {
          credentials: 'include',
          headers,
        }),
        fetch('/api/v1/integrations/api-keys', { credentials: 'include', headers }),
        fetch('/api/v1/courses/manage/list', { credentials: 'include', headers }),
        fetch('/api/v1/integrations/xapi/statements', {
          credentials: 'include',
          headers,
        }),
      ]);

      if (whRes.ok) setEndpoints(await whRes.json());
      if (dlvRes.ok) setDeliveries(await dlvRes.json());
      if (keyRes.ok) setApiKeys(await keyRes.json());
      if (xapiRes.ok) setXapiStatements(await xapiRes.json());
      if (crsRes.ok) {
        const list = (await crsRes.json()) as ManagedCourseOption[];
        setCourses(list);
        setSelectedCourseId((prev) => prev || list[0]?._id || '');
      }
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setRevealedSecret(null);

    const res = await fetch('/api/v1/integrations/webhooks', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        name: whName,
        url: whUrl,
        events: whEvents,
        enabled: true,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message || 'Unable to create webhook endpoint.');
      return;
    }

    setWhName('');
    setWhUrl('');
    setRevealedSecret(data.signingSecret || null);
    setStatusMessage(`Created webhook "${data.endpoint?.name}".`);
    await loadAll();
  };

  const handlePingWebhook = async (endpointId: string) => {
    setError(null);
    const res = await fetch(`/api/v1/integrations/webhooks/${endpointId}/ping`, {
      method: 'POST',
      credentials: 'include',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message || 'Webhook test ping failed.');
      return;
    }
    setStatusMessage(
      `Webhook test ping finished: ${data.status} (${data.httpStatus || data.errorMessage || 'completed'}) in ${data.latencyMs}ms.`,
    );
    await loadAll();
  };

  const handleToggleWebhook = async (ep: WebhookEndpointItem) => {
    await fetch(`/api/v1/integrations/webhooks/${ep.id}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ enabled: !ep.enabled }),
    });
    await loadAll();
  };

  const handleDeleteWebhook = async (endpointId: string) => {
    await fetch(`/api/v1/integrations/webhooks/${endpointId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    await loadAll();
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRevealedApiKey(null);
    const res = await fetch('/api/v1/integrations/api-keys', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        name: keyName,
        scopes: keyScopes,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message || 'Unable to generate API key.');
      return;
    }
    setKeyName('');
    setRevealedApiKey(data.plainTextKey || null);
    setStatusMessage(`Generated headless API key "${data.key?.name}".`);
    await loadAll();
  };

  const handleRevokeKey = async (keyId: string) => {
    await fetch(`/api/v1/integrations/api-keys/${keyId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    await loadAll();
  };

  const handleDownloadScorm = async () => {
    if (!selectedCourseId) return;
    setError(null);
    const res = await fetch(
      `/api/v1/integrations/scorm/export/${selectedCourseId}`,
      {
        credentials: 'include',
        headers,
      },
    );
    if (!res.ok) {
      setError('Unable to export SCORM 1.2 package.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const course = courses.find((c) => c._id === selectedCourseId);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${course?.slug || 'course'}-scorm12.zip`;
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`Downloaded SCORM 1.2 package for "${course?.title}".`);
  };

  const handleImportScorm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setImportingScorm(true);
    try {
      const res = await fetch('/api/v1/integrations/scorm/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          manifestXml,
          courseTitleOverride: scormTitleOverride.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to import SCORM manifest.');
        return;
      }
      setScormTitleOverride('');
      setStatusMessage(
        `Imported draft course "${data.title}" (${data.lessonsCreated} lessons). Open Studio → Courses to review and publish.`,
      );
      await loadAll();
    } finally {
      setImportingScorm(false);
    }
  };

  const selectedCourse = courses.find((c) => c._id === selectedCourseId);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://academy.openlms.local';
  const embedPath = selectedCourse
    ? withBasePath(basePath, `/embed/course/${selectedCourse.slug}`)
    : '';
  const embedIframeCode = selectedCourse
    ? `<iframe src="${origin}${embedPath}" width="100%" height="360" style="border:0;border-radius:12px;overflow:hidden;" title="${selectedCourse.title}"></iframe>`
    : '';

  const copyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setStatusMessage(`Copied ${label} to clipboard.`);
    }
  };

  if (loading) {
    return <StudioPageSkeleton variant="tabs" />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-border pb-4">
        <div className="flex items-center gap-2">
          <Plug className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Integrations, Webhooks &amp; Headless API
          </h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect CRMs, Zapier/Slack workflows, enterprise SCORM/xAPI tools,
          and external websites via signed webhooks, scoped API keys, and
          embeddable widgets.
        </p>
      </div>

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-primary/10 px-4 py-2.5 text-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
          {statusMessage}
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      <Tabs defaultValue="webhooks">
        <TabsList className="flex-wrap">
          <TabsTrigger value="webhooks">Outbound Webhooks</TabsTrigger>
          <TabsTrigger value="api_keys">Headless API Keys</TabsTrigger>
          <TabsTrigger value="scorm_xapi">SCORM 1.2 &amp; xAPI</TabsTrigger>
          <TabsTrigger value="embed">Embed Widget</TabsTrigger>
        </TabsList>

        <TabsContent value="webhooks" className="mt-4 space-y-6">
          {revealedSecret ? (
            <Card className="border-primary/50 bg-primary/5">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Save your HMAC webhook signing secret now (shown once):
                  </p>
                  <code className="mt-1 block text-xs text-primary">
                    {revealedSecret}
                  </code>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyText(revealedSecret, 'webhook secret')}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Secret
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Add Webhook Endpoint</CardTitle>
                <CardDescription>
                  Signed with HMAC-SHA256 (`X-OpenLMS-Signature`).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateWebhook} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Endpoint Name</Label>
                    <Input
                      required
                      value={whName}
                      onChange={(e) => setWhName(e.target.value)}
                      placeholder="Zapier CRM Sync"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Target HTTPS URL</Label>
                    <Input
                      required
                      type="url"
                      value={whUrl}
                      onChange={(e) => setWhUrl(e.target.value)}
                      placeholder="https://hooks.zapier.com/hooks/catch/..."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Subscribed Events</Label>
                    <div className="space-y-1.5">
                      {AVAILABLE_WEBHOOK_EVENTS.map((ev) => {
                        const checked = whEvents.includes(ev.value);
                        return (
                          <label
                            key={ev.value}
                            className="flex items-center gap-2 text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setWhEvents((prev) =>
                                  e.target.checked
                                    ? [...prev, ev.value]
                                    : prev.filter((item) => item !== ev.value),
                                )
                              }
                            />
                            <code>{ev.label}</code>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={whEvents.length === 0}
                  >
                    <Plus className="h-4 w-4" /> Register Webhook
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Configured Webhooks ({endpoints.length})</CardTitle>
                <CardDescription>
                  Dispatched automatically on enrollment, completion, and
                  certificate issue.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {endpoints.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No outbound webhooks configured yet.
                  </p>
                ) : (
                  endpoints.map((ep) => (
                    <div
                      key={ep.id}
                      className="rounded-lg border border-border p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{ep.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {ep.url}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={ep.enabled ? 'default' : 'outline'}>
                            {ep.enabled ? 'Enabled' : 'Paused'}
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handlePingWebhook(ep.id)}
                          >
                            <Send className="h-3.5 w-3.5" /> Ping
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleToggleWebhook(ep)}
                          >
                            {ep.enabled ? 'Pause' : 'Enable'}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDeleteWebhook(ep.id)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>Secret: {ep.maskedSecret}</span>
                        <span>·</span>
                        {ep.events.map((ev) => (
                          <Badge key={ev} variant="outline" className="text-[10px]">
                            {ev}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-primary" /> Recent Webhook
                Deliveries
              </CardTitle>
            </CardHeader>
            <CardContent>
              {deliveries.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No delivery logs recorded yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {deliveries.slice(0, 10).map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={d.status === 'success' ? 'default' : 'outline'}
                          className={
                            d.status === 'success'
                              ? undefined
                              : 'border-destructive/50 text-destructive'
                          }
                        >
                          {d.status}
                        </Badge>
                        <code>{d.event}</code>
                        <span className="text-muted-foreground">
                          → {d.endpointName}
                        </span>
                      </div>
                      <span className="text-muted-foreground">
                        {d.httpStatus ? `HTTP ${d.httpStatus} · ` : ''}
                        {d.latencyMs}ms
                        {d.errorMessage ? ` · ${d.errorMessage}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="api_keys" className="mt-4 space-y-6">
          {revealedApiKey ? (
            <Card className="border-primary/50 bg-primary/5">
              <CardContent className="space-y-2 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Copy your Headless API Key now (cannot be shown again):
                    </p>
                    <code className="mt-1 block text-xs text-primary">
                      {revealedApiKey}
                    </code>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyText(revealedApiKey, 'API key')}
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy Key
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded bg-background p-2.5 text-[11px] text-muted-foreground">
                  {`curl -H "X-API-Key: ${revealedApiKey}" "${origin}/api/v1/public/headless/courses"`}
                </pre>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Generate Headless API Key</CardTitle>
                <CardDescription>
                  Authenticate external sites at `/api/v1/public/headless/*`.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateApiKey} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Key Name</Label>
                    <Input
                      required
                      value={keyName}
                      onChange={(e) => setKeyName(e.target.value)}
                      placeholder="Marketing Website Catalog"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Scopes</Label>
                    {AVAILABLE_API_SCOPES.map((sc) => {
                      const checked = keyScopes.includes(sc.value);
                      return (
                        <label
                          key={sc.value}
                          className="flex items-center gap-2 text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setKeyScopes((prev) =>
                                e.target.checked
                                  ? [...prev, sc.value]
                                  : prev.filter((item) => item !== sc.value),
                              )
                            }
                          />
                          <code>{sc.label}</code>
                        </label>
                      );
                    })}
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={keyScopes.length === 0}
                  >
                    <KeyRound className="h-4 w-4" /> Generate Key
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Active &amp; Revoked Keys ({apiKeys.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {apiKeys.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No headless API keys generated yet.
                  </p>
                ) : (
                  apiKeys.map((k) => (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{k.name}</span>
                          <Badge variant={k.revoked ? 'outline' : 'default'}>
                            {k.revoked ? 'Revoked' : 'Active'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Prefix: <code>{k.keyPrefix}...</code> · Scopes:{' '}
                          {k.scopes.join(', ')}
                        </p>
                      </div>
                      {!k.revoked ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRevokeKey(k.id)}
                        >
                          Revoke
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="scorm_xapi" className="mt-4 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileArchive className="h-4 w-4 text-primary" /> Export Course
                  as SCORM 1.2 (.zip)
                </CardTitle>
                <CardDescription>
                  Bundles `imsmanifest.xml`, HTML SCO units, and SCORM API bridge.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Select Course</Label>
                  <Select
                    value={selectedCourseId || undefined}
                    onValueChange={setSelectedCourseId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a course..." />
                    </SelectTrigger>
                    <SelectContent>
                      {courses.map((c) => (
                        <SelectItem key={c._id} value={c._id}>
                          {c.title} ({c.status})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={handleDownloadScorm}
                  disabled={!selectedCourseId}
                >
                  <Download className="h-4 w-4" /> Download SCORM 1.2 ZIP
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Upload className="h-4 w-4 text-primary" /> Import SCORM
                  Manifest
                </CardTitle>
                <CardDescription>
                  Parse `imsmanifest.xml` into a draft OpenLMS course.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleImportScorm} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label>Course Title Override (optional)</Label>
                    <Input
                      value={scormTitleOverride}
                      onChange={(e) => setScormTitleOverride(e.target.value)}
                      placeholder="Leave blank to read from manifest"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>imsmanifest.xml Contents</Label>
                    <Textarea
                      rows={6}
                      value={manifestXml}
                      onChange={(e) => setManifestXml(e.target.value)}
                    />
                  </div>
                  <Button type="submit" disabled={importingScorm}>
                    {importingScorm ? 'Importing...' : 'Import as Draft Course'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Recent xAPI Statements (`/api/v1/integrations/xapi/statements`)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {xapiStatements.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No xAPI statements ingested yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {xapiStatements.slice(0, 10).map((st) => (
                    <div
                      key={st.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                    >
                      <span>
                        <strong>{st.actorLabel}</strong>{' '}
                        <Badge variant="outline">{st.verbLabel || st.verbId}</Badge>{' '}
                        → <code>{st.objectId}</code>
                      </span>
                      <span className="text-muted-foreground">
                        {st.createdAt ? new Date(st.createdAt).toLocaleString() : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="embed" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-primary" /> Embeddable Course
                Widget
              </CardTitle>
              <CardDescription>
                Drop a live branded course card onto Notion, Webflow, WordPress,
                or company portals.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Select Course to Embed</Label>
                <Select
                  value={selectedCourseId || undefined}
                  onValueChange={setSelectedCourseId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a course..." />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((c) => (
                      <SelectItem key={c._id} value={c._id}>
                        {c.title} ({c.status})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedCourse ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label>Iframe Embed Snippet</Label>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          copyText(embedIframeCode, 'iframe embed snippet')
                        }
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy Snippet
                      </Button>
                    </div>
                    <pre className="overflow-x-auto rounded-md border border-border bg-muted p-3 text-xs">
                      {embedIframeCode}
                    </pre>
                  </div>

                  {selectedCourse.status === 'published' ? (
                    <div className="space-y-1.5">
                      <Label>Live Widget Preview</Label>
                      <iframe
                        src={embedPath}
                        title={selectedCourse.title}
                        className="h-[340px] w-full rounded-xl border border-border"
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Publish this course first so the public embed widget renders
                      for external visitors.
                    </p>
                  )}
                </>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
