'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from 'lucide-react';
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

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() || '';
  const { tenant, theme, basePath } = useTenantContext();
  const brandName = theme.branding.brandName || tenant.name;

  const [tokenStatus, setTokenStatus] = useState<
    'checking' | 'valid' | 'invalid'
  >(token ? 'checking' : 'invalid');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    if (!token) {
      setTokenStatus('invalid');
      return;
    }

    setTokenStatus('checking');
    fetch(
      `/api/v1/auth/reset-password/verify?token=${encodeURIComponent(token)}`,
      {
        method: 'GET',
        credentials: 'include',
        headers: {
          ...buildTenantClientHeaders(tenant.slug),
        },
      },
    )
      .then(async (res) => {
        if (!res.ok) return { valid: false };
        return res.json().catch(() => ({ valid: false }));
      })
      .then((data) => {
        if (!active) return;
        setTokenStatus(data?.valid ? 'valid' : 'invalid');
      })
      .catch(() => {
        if (!active) return;
        setTokenStatus('invalid');
      });

    return () => {
      active = false;
    };
  }, [token, tenant.slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({ token, newPassword }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setTokenStatus('invalid');
          return;
        }
        setError(
          data.message || 'Unable to reset password. Please try again.',
        );
        return;
      }

      setCompleted(true);
    } catch {
      setError('Network error while updating your password. Please retry.');
    } finally {
      setSubmitting(false);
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
          <CardTitle className="text-2xl">
            {completed
              ? 'Password updated'
              : tokenStatus === 'invalid'
                ? 'Reset link unavailable'
                : 'Choose a new password'}
          </CardTitle>
          <CardDescription>
            {completed
              ? 'Your password has been changed and all older sessions have been signed out.'
              : tokenStatus === 'checking'
                ? 'Verifying your password reset link...'
                : tokenStatus === 'invalid'
                  ? 'This password reset link is invalid, expired, or has already been used.'
                  : 'Enter a strong new password for your account.'}
          </CardDescription>
        </CardHeader>

        {tokenStatus === 'checking' ? (
          <CardContent className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </CardContent>
        ) : completed ? (
          <>
            <CardContent>
              <div
                className="flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm"
                role="status"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <p className="text-muted-foreground">
                  You can now sign in to <strong>{brandName}</strong> with your
                  new password.
                </p>
              </div>
            </CardContent>
            <CardFooter>
              <Link href={withBasePath(basePath, '/login')} className="w-full">
                <Button
                  type="button"
                  className="w-full"
                  shape={theme.components.buttonVariant}
                >
                  Continue to Sign In
                </Button>
              </Link>
            </CardFooter>
          </>
        ) : tokenStatus === 'invalid' ? (
          <>
            <CardContent>
              <div
                className="flex items-start gap-3 rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-sm"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <p className="text-muted-foreground">
                  Password reset links expire after 30 minutes and can only be
                  used once. Request a fresh link to continue.
                </p>
              </div>
            </CardContent>
            <CardFooter className="flex flex-col items-stretch gap-3">
              <Link
                href={withBasePath(basePath, '/forgot-password')}
                className="w-full"
              >
                <Button
                  type="button"
                  className="w-full"
                  shape={theme.components.buttonVariant}
                >
                  Request New Reset Link
                </Button>
              </Link>
              <p className="text-center text-xs text-muted-foreground">
                <Link
                  href={withBasePath(basePath, '/login')}
                  className="font-medium text-primary hover:underline"
                >
                  Back to Sign In
                </Link>
              </p>
            </CardFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">New Password</Label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={64}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="pl-9 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirm New Password</Label>
                <Input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={64}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                />
              </div>

              <p className="text-xs text-muted-foreground">
                Minimum 8 characters. Updating your password signs out existing
                sessions.
              </p>

              {error ? (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}
            </CardContent>

            <CardFooter className="flex flex-col items-stretch gap-3">
              <Button
                type="submit"
                disabled={submitting}
                shape={theme.components.buttonVariant}
              >
                {submitting ? 'Updating password...' : 'Reset Password'}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                <Link
                  href={withBasePath(basePath, '/login')}
                  className="font-medium text-primary hover:underline"
                >
                  Back to Sign In
                </Link>
              </p>
            </CardFooter>
          </form>
        )}
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-[75vh] max-w-md items-center justify-center px-6 py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
