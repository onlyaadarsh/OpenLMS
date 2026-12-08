'use client';

import React, { useState } from 'react';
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

export default function TenantOnboardingPage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [academyName, setAcademyName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAcademyNameChange = (value: string) => {
    setAcademyName(value);
    if (!slugTouched) {
      const autoSlug = value
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      setSlug(autoSlug);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // 1. Register or sign in the platform owner account
      let authRes = await fetch('/api/v1/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email, password }),
      });

      if (authRes.status === 409) {
        authRes = await fetch('/api/v1/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
      }

      const authData = await authRes.json().catch(() => ({}));
      if (!authRes.ok) {
        setError(authData.message || 'Account setup failed.');
        return;
      }

      // 2. Provision the tenant workspace + default domain + default theme
      const tenantRes = await fetch('/api/v1/tenants', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authData.access_token}`,
        },
        body: JSON.stringify({
          name: academyName,
          slug: slug.toLowerCase().trim(),
          accountType: 'organization',
        }),
      });

      const tenantData = await tenantRes.json().catch(() => ({}));
      if (!tenantRes.ok) {
        setError(tenantData.message || 'Workspace provisioning failed.');
        return;
      }

      router.push(`/site/${tenantData.tenant.slug}/studio`);
    } catch {
      setError('Unable to reach backend API. Ensure @openlms/api is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <div className="mb-6">
        <Link href="/" className="text-xs font-medium text-primary hover:underline">
          ← Back to OpenLMS
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Launch Your White-Label Academy</CardTitle>
          <CardDescription>
            Creates your owner account, isolated tenant workspace, default theme,
            and live preview site.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="firstName">First Name</Label>
                <Input
                  id="firstName"
                  required
                  minLength={2}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Aadarsh"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lastName">Last Name</Label>
                <Input
                  id="lastName"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Sharma"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Work Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@academy.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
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

            <div className="space-y-1.5 border-t border-border pt-4">
              <Label htmlFor="academyName">Academy / Organization Name</Label>
              <Input
                id="academyName"
                required
                minLength={2}
                value={academyName}
                onChange={(e) => handleAcademyNameChange(e.target.value)}
                placeholder="Leadership Excellence Institute"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="slug">Workspace Subdomain Slug</Label>
              <Input
                id="slug"
                required
                minLength={3}
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                placeholder="leadership-institute"
              />
              <p className="text-xs text-muted-foreground">
                Preview URL:{' '}
                <code className="font-mono text-foreground">
                  /site/{slug || 'your-slug'}
                </code>{' '}
                or{' '}
                <code className="font-mono text-foreground">
                  {slug || 'your-slug'}.localhost:3000
                </code>
              </p>
            </div>

            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </CardContent>

          <CardFooter>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Provisioning Workspace...' : 'Create Academy'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
