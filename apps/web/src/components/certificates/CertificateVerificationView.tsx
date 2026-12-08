'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import type { PublicCertificateVerification } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export function CertificateVerificationView({
  credential,
}: {
  credential: PublicCertificateVerification | null;
}) {
  const [copied, setCopied] = useState(false);

  if (!credential) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-xl items-center px-6 py-16">
        <Card className="w-full text-center shadow-md">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <CardTitle>Credential Not Found</CardTitle>
            <CardDescription>
              We could not find a verified OpenLMS certificate matching this
              credential ID. Check the ID or contact the issuing academy.
            </CardDescription>
          </CardHeader>
          <CardFooter className="justify-center">
            <Button asChild variant="outline">
              <Link href="/">Return Home</Link>
            </Button>
          </CardFooter>
        </Card>
      </main>
    );
  }

  const issuedDate = new Date(credential.issuedAt);
  const formattedDate = issuedDate.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const linkedInUrl = new URL('https://www.linkedin.com/profile/add');
  linkedInUrl.searchParams.set('startTask', 'CERTIFICATION_NAME');
  linkedInUrl.searchParams.set('name', credential.courseTitle);
  linkedInUrl.searchParams.set('organizationName', credential.academyName);
  linkedInUrl.searchParams.set('issueYear', String(issuedDate.getUTCFullYear()));
  linkedInUrl.searchParams.set('issueMonth', String(issuedDate.getUTCMonth() + 1));
  linkedInUrl.searchParams.set('certUrl', credential.verifyUrl);
  linkedInUrl.searchParams.set('certId', credential.credentialId);

  const handleCopy = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard
        .writeText(credential.verifyUrl)
        .catch(() => undefined);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Card
        className={`overflow-hidden shadow-xl ${
          credential.revoked
            ? 'border-destructive/50'
            : 'border-emerald-500/30'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-6 py-4 ${
            credential.revoked
              ? 'bg-destructive/10 text-destructive'
              : 'bg-emerald-500/10 text-emerald-700'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            {credential.revoked ? (
              <>
                <ShieldAlert className="h-5 w-5" />
                Credential Revoked
              </>
            ) : (
              <>
                <CheckCircle2 className="h-5 w-5" />
                Verified Authentic Credential
              </>
            )}
          </div>
          <Badge variant="outline" className="font-mono text-xs bg-background">
            {credential.credentialId}
          </Badge>
        </div>

        <CardHeader className="space-y-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            {credential.academyLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={credential.academyLogoUrl}
                alt={credential.academyName}
                className="h-10 w-10 rounded-md object-contain"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Award className="h-5 w-5" />
              </div>
            )}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Issued By
              </p>
              <p className="font-semibold text-foreground">
                {credential.academyName}
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              {credential.templateSnapshot?.title || 'Certificate of Completion'}
            </p>
            <CardTitle className="font-heading text-3xl text-foreground">
              {credential.recipientName}
            </CardTitle>
            <CardDescription className="text-base text-foreground/80">
              Successfully completed{' '}
              <span className="font-semibold text-primary">
                {credential.courseTitle}
              </span>
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="grid gap-6 py-6 sm:grid-cols-3">
          <div className="space-y-4 sm:col-span-2 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Issue Date</p>
              <p className="font-medium text-foreground">{formattedDate}</p>
            </div>
            {credential.templateSnapshot?.signatoryName ? (
              <div>
                <p className="text-xs text-muted-foreground">Authorized By</p>
                <p className="font-medium text-foreground">
                  {credential.templateSnapshot.signatoryName}
                  {credential.templateSnapshot.signatoryTitle
                    ? ` — ${credential.templateSnapshot.signatoryTitle}`
                    : ''}
                </p>
              </div>
            ) : null}
            {credential.revoked && credential.revokedReason ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                Revocation reason: {credential.revokedReason}
              </div>
            ) : null}
          </div>

          {credential.qrSvg ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(credential.qrSvg)}`}
                alt={`QR verification code for ${credential.credentialId}`}
                className="h-28 w-28"
              />
              <span className="mt-1 text-[10px] text-slate-500">
                Public Verification QR
              </span>
            </div>
          ) : null}
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 py-4">
          <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
                Copied Link
              </>
            ) : (
              <>
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy Verification URL
              </>
            )}
          </Button>

          {!credential.revoked ? (
            <Button asChild size="sm">
              <a
                href={linkedInUrl.toString()}
                target="_blank"
                rel="noopener noreferrer"
              >
                Add to LinkedIn Profile
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
              </a>
            </Button>
          ) : null}
        </CardFooter>
      </Card>
    </main>
  );
}
