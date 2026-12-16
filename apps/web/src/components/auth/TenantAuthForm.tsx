'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
import {
  canAccessStudio,
  getPostAuthRedirectPath,
  sanitizeInternalRedirectPath,
} from '@/lib/client/auth-session';

export function TenantAuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const { tenant, theme, basePath, refreshActor } = useTenantContext();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'login' || typeof window === 'undefined') return;
    const reason = new URLSearchParams(window.location.search).get('reason');
    if (reason === 'unauthorized') {
      setAuthNotice(
        'Studio access is restricted. Sign in with an authorized Admin, Instructor, or Reviewer account.',
      );
    } else if (reason === 'session_expired') {
      setAuthNotice('Your session expired. Please sign in again.');
    }
  }, [mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint =
        mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body =
        mode === 'register'
          ? { firstName, lastName, email, password }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Authentication failed. Check your details.');
        return;
      }

      const freshActor = await refreshActor();
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const safeNext = sanitizeInternalRedirectPath(rawNext);
      const isStudioAllowed = freshActor
        ? canAccessStudio(freshActor)
        : getPostAuthRedirectPath(data.roles, data.user?.isSuperAdmin) ===
          '/studio';

      const defaultDest = freshActor
        ? getPostAuthRedirectPath(freshActor.roles, freshActor.isSuperAdmin)
        : getPostAuthRedirectPath(data.roles, data.user?.isSuperAdmin);

      const destination =
        safeNext && (!safeNext.startsWith('/studio') || isStudioAllowed)
          ? safeNext
          : defaultDest;

      router.push(withBasePath(basePath, destination));
      router.refresh();
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setLoading(false);
    }
  };

  const brandName = theme.branding.brandName || tenant.name;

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
            {mode === 'login'
              ? `Sign in to ${brandName}`
              : `Create your ${brandName} account`}
          </CardTitle>
          <CardDescription>
            {mode === 'login'
              ? 'Learners go straight to My Learning; workspace admins and instructors open Admin Studio.'
              : 'Join this academy to enroll in courses and track your progress.'}
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {authNotice ? (
              <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                {authNotice}
              </p>
            ) : null}
            {mode === 'register' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    required
                    minLength={2}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Ada"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Lovelace"
                  />
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="password">Password</Label>
                {mode === 'login' ? (
                  <Link
                    href={withBasePath(basePath, '/forgot-password')}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                ) : null}
              </div>
              <Input
                id="password"
                type="password"
                required
                minLength={7}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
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
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {mode === 'login' ? (
                <>
                  New to {brandName}?{' '}
                  <Link
                    href={withBasePath(basePath, '/register')}
                    className="font-medium text-primary hover:underline"
                  >
                    Create an account
                  </Link>
                </>
              ) : (
                <>
                  Already a member?{' '}
                  <Link
                    href={withBasePath(basePath, '/login')}
                    className="font-medium text-primary hover:underline"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
