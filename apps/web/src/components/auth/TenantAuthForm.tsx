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
  const [googleAuth, setGoogleAuth] = useState<{
    enabled: boolean;
    allowSignUp: boolean;
  }>({ enabled: false, allowSignUp: true });
  const [isStudioTarget, setIsStudioTarget] = useState(false);
  const [googleNextPath, setGoogleNextPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/auth/tenant/providers?tenant=${encodeURIComponent(tenant.slug)}`, {
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.google) {
          setGoogleAuth({
            enabled: Boolean(data.google.enabled),
            allowSignUp: data.google.allowSignUp !== false,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tenant.slug]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawNext = params.get('next');
    const safeNext = sanitizeInternalRedirectPath(rawNext);
    setGoogleNextPath(safeNext);
    setIsStudioTarget(
      Boolean(
        safeNext === '/studio' ||
          safeNext?.startsWith('/studio/') ||
          (basePath &&
            (safeNext === `${basePath}/studio` ||
              safeNext?.startsWith(`${basePath}/studio/`))),
      ),
    );

    if (mode !== 'login') return;
    const reason = params.get('reason');
    if (reason === 'unauthorized') {
      setAuthNotice(
        'Studio access is restricted. Sign in with an authorized Admin, Instructor, or Reviewer account.',
      );
    } else if (reason === 'session_expired') {
      setAuthNotice('Your session expired. Please sign in again.');
    } else if (reason === 'admin_password_required') {
      setAuthNotice(
        'Academy admins and instructors must sign in with email and password.',
      );
    } else if (reason === 'signup_disabled') {
      setAuthNotice(
        'New student sign-ups via Google are disabled for this academy.',
      );
    } else if (reason === 'oauth_cancelled') {
      setAuthNotice('Google sign-in was cancelled.');
    } else if (reason === 'oauth_failed') {
      setAuthNotice(
        'Unable to verify Google sign-in. Please try again or use email and password.',
      );
    }
  }, [mode, basePath]);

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
              ? 'Learners go straight to the academy homepage; workspace admins and instructors open Admin Studio.'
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

            {googleAuth.enabled &&
            !isStudioTarget &&
            (mode === 'login' || googleAuth.allowSignUp) ? (
              <div className="space-y-3">
                <a
                  href={`/api/v1/auth/tenant/google?tenant=${encodeURIComponent(tenant.slug)}${
                    googleNextPath
                      ? `&next=${encodeURIComponent(googleNextPath)}`
                      : ''
                  }`}
                  className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                  >
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.23 1.16-3.25 0-6.01-2.19-7-5.15H.98v3.14C3.05 21.3 7.28 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5 14c-.25-.72-.39-1.49-.39-2.29s.14-1.57.39-2.29V6.28H.98C.36 7.51 0 8.9 0 10.37c0 1.47.36 2.86.98 4.09L5 14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.79 0 3.41.62 4.68 1.82l3.51-3.51C18.08 1.19 15.3 0 12 0 7.28 0 3.05 2.7.98 6.86L5 9.99c.99-2.96 3.75-5.24 7-5.24Z"
                    />
                  </svg>
                  <span>
                    {mode === 'register'
                      ? 'Sign up with Google'
                      : 'Continue with Google'}
                  </span>
                </a>
                <div className="relative flex items-center py-0.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <div className="flex-grow border-t border-border" />
                  <span className="px-2.5">Or continue with email</span>
                  <div className="flex-grow border-t border-border" />
                </div>
              </div>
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
