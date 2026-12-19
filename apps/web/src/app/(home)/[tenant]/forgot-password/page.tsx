'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

export default function ForgotPasswordPage() {
  const { tenant, theme, basePath } = useTenantContext();
  const brandName = theme.branding.brandName || tenant.name;

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/v1/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          data.message ||
            'Unable to send reset instructions right now. Please try again.',
        );
        return;
      }

      setSubmittedMessage(
        data.message ||
          'If an account matches that email address, a password reset link has been sent.',
      );
    } catch {
      setError('Network error while contacting server. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-md items-center px-6 py-12">
      <Card
        variant={theme.components.cardVariant}
        className="w-full shadow-lg"
      >
        <CardHeader className="space-y-2">
          <div className="inline-flex w-fit items-center rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {brandName}
          </div>
          <CardTitle className="text-2xl">Forgot your password?</CardTitle>
          <CardDescription>
            Enter the email address associated with your account and we&apos;ll
            send a time-limited link to reset your password.
          </CardDescription>
        </CardHeader>

        {submittedMessage ? (
          <>
            <CardContent className="space-y-4">
              <div
                className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm"
                role="status"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div className="space-y-1">
                  <p className="font-medium text-foreground">
                    Check your inbox
                  </p>
                  <p className="text-muted-foreground">{submittedMessage}</p>
                  <p className="pt-1 text-xs text-muted-foreground">
                    The link stays active for 30 minutes and can only be used
                    once.
                  </p>
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex flex-col items-stretch gap-3">
              <Link href={withBasePath(basePath, '/login')} className="w-full">
                <Button
                  type="button"
                  className="w-full"
                  shape={theme.components.buttonVariant}
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to Sign In
                </Button>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setSubmittedMessage(null);
                  setError(null);
                }}
                className="text-center text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
              >
                Use a different email address
              </button>
            </CardFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="reset-email">Email</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="reset-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="pl-9"
                  />
                </div>
              </div>

              {error ? (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}
            </CardContent>

            <CardFooter className="flex flex-col items-stretch gap-3">
              <Button
                type="submit"
                disabled={loading}
                shape={theme.components.buttonVariant}
              >
                {loading ? 'Sending link...' : 'Send Reset Link'}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Remembered your password?{' '}
                <Link
                  href={withBasePath(basePath, '/login')}
                  className="font-medium text-primary hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </CardFooter>
          </form>
        )}
      </Card>
    </div>
  );
}
