'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Award, Ban, Download, ExternalLink } from 'lucide-react';
import type { CertificateDetail } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { buildTenantClientHeaders, withBasePath } from '@/lib/client/tenant-client';

export function IssuedCertificatesPanel({
  tenantSlug,
  basePath,
  certificates,
  onReload,
}: {
  tenantSlug: string;
  basePath: string;
  certificates: CertificateDetail[];
  onReload: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDownload = async (credentialId: string) => {
    const res = await fetch(
      `/api/v1/certificates/${encodeURIComponent(credentialId)}/pdf`,
      {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
      },
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certificate-${credentialId}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRevoke = async (credentialId: string) => {
    setBusyId(credentialId);
    try {
      await fetch(
        `/api/v1/certificates/${encodeURIComponent(credentialId)}/revoke`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildTenantClientHeaders(tenantSlug),
          },
          body: JSON.stringify({ reason: 'Revoked by academy administrator' }),
        },
      );
      await onReload();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Award className="h-4 w-4 text-primary" />
          Issued Credentials
        </CardTitle>
        <CardDescription>
          Certificates issued automatically upon course completion or manually by
          instructors.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {certificates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No certificates have been issued in this workspace yet.
          </p>
        ) : (
          <div className="space-y-3">
            {certificates.map((cert) => (
              <div
                key={cert.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4 text-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {cert.credentialId}
                    </span>
                    <Badge variant={cert.revoked ? 'outline' : 'default'}>
                      {cert.revoked ? 'Revoked' : 'Valid'}
                    </Badge>
                  </div>
                  <p className="font-medium text-foreground">
                    {cert.recipientName} — {cert.courseTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Issued {new Date(cert.issuedAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleDownload(cert.credentialId)}
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    PDF
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={withBasePath(basePath, `/verify/${cert.credentialId}`)}
                      target="_blank"
                    >
                      Verify
                      <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  {!cert.revoked ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      disabled={busyId === cert.credentialId}
                      onClick={() => handleRevoke(cert.credentialId)}
                    >
                      <Ban className="mr-1 h-3.5 w-3.5" />
                      Revoke
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
