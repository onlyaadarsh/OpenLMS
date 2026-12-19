'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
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
import { resolvePostAuthDestination } from '@/lib/client/tenant-usage';

function AppLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode =
    searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextParam = searchParams.get('next');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint =
        mode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { firstName, lastName, email, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Authentication failed.');
        return;
      }

      const wsRes = await fetch('/api/v1/tenants/my-workspaces', {
        credentials: 'include',
        cache: 'no-store',
      }).catch(() => null);
      const wsList =
        wsRes && wsRes.ok
          ? ((await wsRes.json().catch(() => [])) as Array<{
              slug: string;
              primaryHost?: string;
              studioUrl?: string;
              storefrontUrl?: string;
            }>)
          : [];
      const dest = resolvePostAuthDestination(
        Array.isArray(wsList) ? wsList : [],
        nextParam,
      );
      if (dest.startsWith('http://') || dest.startsWith('https://')) {
        window.location.href = dest;
      } else {
        router.push(dest);
      }
    } catch {
      setError('Unable to reach backend API.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="text-xs font-medium text-primary hover:underline">
          ← Back
        </Link>
        <span className="text-xs text-muted-foreground">
          {mode === 'register' ? 'New Account Setup' : 'Account Sign In'}
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {mode === 'login'
              ? 'Sign in to Workspace Console'
              : 'Create Platform Account'}
          </CardTitle>
          <CardDescription>
            Access your academies, plan limits, edge routing, and Studio links.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {mode === 'register' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="loginFirst">First Name</Label>
                  <Input
                    id="loginFirst"
                    required
                    minLength={2}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loginLast">Last Name</Label>
                  <Input
                    id="loginLast"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="loginEmail">Email</Label>
              <Input
                id="loginEmail"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@classroot.in"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="loginPassword">Password</Label>
              <Input
                id="loginPassword"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            {error ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </CardContent>

          <CardFooter className="flex flex-col gap-3">
            <Button type="submit" className="w-full" disabled={loading}>
              {loading
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </Button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode(mode === 'login' ? 'register' : 'login');
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              {mode === 'login'
                ? "Don't have an account? Create one"
                : 'Already have an account? Sign in'}
            </button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}

export default function AppLoginPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-md px-6 py-20 text-center text-sm text-muted-foreground">
          Loading sign-in...
        </main>
      }
    >
      <AppLoginForm />
    </Suspense>
  );
}
