'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Mail, RefreshCw, Send } from 'lucide-react';
import { EmailTemplateType, type EmailThemeConfig } from '@openlms/types';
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
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

interface EmailLogItem {
  _id: string;
  recipient_email: string;
  template_type: string;
  subject: string;
  status: string;
  createdAt: string;
}

interface PaginatedEmailLogs {
  items: EmailLogItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const LOGS_PAGE_SIZE = 10;

export function EmailDesignerPanel({
  tenantSlug,
  emailTheme,
  onChange,
}: {
  tenantSlug: string;
  emailTheme: EmailThemeConfig;
  onChange: (next: EmailThemeConfig) => void;
}) {
  const [templateType, setTemplateType] = useState<EmailTemplateType>(
    EmailTemplateType.CERTIFICATE_EARNED,
  );
  const [preview, setPreview] = useState<{
    subject: string;
    html: string;
  } | null>(null);
  const [logs, setLogs] = useState<EmailLogItem[]>([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsTotalPages, setLogsTotalPages] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    const headers = buildTenantClientHeaders(tenantSlug);
    const previewRes = await fetch('/api/v1/notifications/preview', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({
        type: templateType,
        recipientName: 'Ada Lovelace',
        courseTitle: 'Executive Systems Architecture',
        amountLabel: '$99.00',
        credentialId: 'OLMS-DEMO-2026',
      }),
    });

    if (previewRes.ok) {
      const data = await previewRes.json().catch(() => null);
      if (data?.html) setPreview(data);
    }
  }, [templateType, tenantSlug]);

  const loadLogs = useCallback(
    async (page = logsPage) => {
      setLoadingLogs(true);
      try {
        const headers = buildTenantClientHeaders(tenantSlug);
        const logsRes = await fetch(
          `/api/v1/notifications/logs?page=${page}&limit=${LOGS_PAGE_SIZE}`,
          {
            credentials: 'include',
            headers,
            cache: 'no-store',
          },
        );
        if (!logsRes.ok) return;
        const data = (await logsRes.json().catch(() => null)) as
          | PaginatedEmailLogs
          | EmailLogItem[]
          | null;
        if (Array.isArray(data)) {
          setLogs(data);
          setLogsTotal(data.length);
          setLogsTotalPages(1);
        } else if (data && Array.isArray(data.items)) {
          setLogs(data.items);
          setLogsTotal(Number(data.total || 0));
          setLogsTotalPages(Math.max(1, Number(data.totalPages || 1)));
        }
      } finally {
        setLoadingLogs(false);
      }
    },
    [logsPage, tenantSlug],
  );

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  useEffect(() => {
    void loadLogs(logsPage);
  }, [loadLogs, logsPage]);

  const handleSendTest = async () => {
    setSendingTest(true);
    setTestNotice(null);
    try {
      const res = await fetch('/api/v1/notifications/test-email', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          type: templateType,
          toEmail: testEmailTo.trim() || undefined,
          recipientName: 'Ada Lovelace',
          courseTitle: 'Executive Systems Architecture',
          amountLabel: '$99.00',
          credentialId: 'OLMS-DEMO-2026',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setTestNotice(
          `Logged test "${templateType}" email (status: ${data.status}).`,
        );
        if (logsPage !== 1) {
          setLogsPage(1);
        } else {
          await loadLogs(1);
        }
      } else {
        setTestNotice(data.message || 'Unable to send test email.');
      }
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-primary" />
              Email Branding Settings
            </CardTitle>
            <CardDescription>
              Published theme branding &amp; footer apply automatically to
              Welcome, Receipt, and Certificate emails.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>Reply-To Support Email</Label>
              <Input
                type="email"
                value={emailTheme.replyToEmail || ''}
                onChange={(e) =>
                  onChange({
                    ...emailTheme,
                    replyToEmail: e.target.value.trim() || undefined,
                  })
                }
                placeholder="support@academy.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Header Background Color Override</Label>
              <Input
                value={emailTheme.headerBackgroundColor || ''}
                onChange={(e) =>
                  onChange({
                    ...emailTheme,
                    headerBackgroundColor: e.target.value.trim() || undefined,
                  })
                }
                placeholder="#2563eb or 221 83% 53%"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Email Footer Legal / Brand Note</Label>
              <Input
                value={emailTheme.footerText || ''}
                onChange={(e) =>
                  onChange({
                    ...emailTheme,
                    footerText: e.target.value || undefined,
                  })
                }
                placeholder="Acme Academy · 100 Learning Way"
              />
            </div>

            <div className="border-t border-border pt-4 space-y-3">
              <Label>Send Test Email (Published Theme)</Label>
              <div className="flex gap-2">
                <Input
                  type="email"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="Optional recipient (defaults to you)"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={sendingTest}
                  onClick={handleSendTest}
                >
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  {sendingTest ? 'Sending...' : 'Test'}
                </Button>
              </div>
              {testNotice ? (
                <p className="text-xs text-primary">{testNotice}</p>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Transactional Email Preview
              </CardTitle>
              {preview ? (
                <CardDescription className="mt-1">
                  Subject: <span className="font-medium">{preview.subject}</span>
                </CardDescription>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={templateType}
                onValueChange={(value) =>
                  setTemplateType(value as EmailTemplateType)
                }
              >
                <SelectTrigger className="h-9 w-[170px] text-xs">
                  <SelectValue placeholder="Email template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EmailTemplateType.WELCOME}>
                    Welcome Email
                  </SelectItem>
                  <SelectItem value={EmailTemplateType.ENROLLMENT_RECEIPT}>
                    Enrollment Receipt
                  </SelectItem>
                  <SelectItem value={EmailTemplateType.CERTIFICATE_EARNED}>
                    Certificate Earned
                  </SelectItem>
                  <SelectItem value={EmailTemplateType.PASSWORD_RESET}>
                    Password Reset
                  </SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => {
                  void loadPreview();
                  void loadLogs(logsPage);
                }}
                title="Refresh preview"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {preview ? (
              <iframe
                title="Branded email preview"
                sandbox=""
                srcDoc={preview.html}
                className="h-[420px] w-full rounded-lg border border-border bg-white"
              />
            ) : (
              <div className="h-[420px] animate-pulse rounded-lg bg-muted/40" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Recent Delivery Audit Logs</CardTitle>
            <CardDescription>
              Tracks SMTP deliveries and simulated local dev dispatches.
            </CardDescription>
          </div>
          {logsTotal > 0 ? (
            <span className="text-xs text-muted-foreground">
              Showing {(logsPage - 1) * LOGS_PAGE_SIZE + 1}–
              {Math.min(logsPage * LOGS_PAGE_SIZE, logsTotal)} of {logsTotal}
            </span>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {loadingLogs
                ? 'Loading delivery audit logs...'
                : 'No transactional emails recorded yet.'}
            </p>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div
                  key={log._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {log.subject}
                    </p>
                    <p className="truncate text-muted-foreground">
                      To: {log.recipient_email} · {log.template_type}
                      {log.createdAt
                        ? ` · ${new Date(log.createdAt).toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                  <Badge
                    variant={
                      log.status === 'sent'
                        ? 'default'
                        : log.status === 'failed'
                          ? 'outline'
                          : 'secondary'
                    }
                    className="shrink-0 uppercase"
                  >
                    {log.status}
                  </Badge>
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
                  onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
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
                    setLogsPage((p) => Math.min(logsTotalPages, p + 1))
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
