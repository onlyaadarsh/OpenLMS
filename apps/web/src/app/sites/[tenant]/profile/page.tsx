'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { UserProfileEditor } from '@/components/profile/UserProfileEditor';
import { StorefrontPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';

export default function LearnerProfilePage() {
  const { actor, actorLoading, theme, basePath } = useTenantContext();

  if (actorLoading) {
    return <StorefrontPageSkeleton variant="profile" />;
  }

  if (!actor) {
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-md items-center px-6 py-12">
        <Card className="w-full text-center">
          <CardHeader>
            <CardTitle>Sign in to manage your profile</CardTitle>
            <CardDescription>
              Access your profile photo, contact details, and password settings.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild shape={theme.components.buttonVariant}>
              <Link href={withBasePath(basePath, '/login')}>
                <LogIn className="mr-2 h-4 w-4" />
                Sign In
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={withBasePath(basePath, '/my-learning')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to My Learning
          </Link>
          <h1 className="mt-2 font-heading text-2xl font-bold text-foreground">
            Your Profile
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your learning account photo, display name, and details.
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          shape={theme.components.buttonVariant}
        >
          <Link href={withBasePath(basePath, '/courses')}>
            <BookOpen className="mr-1.5 h-3.5 w-3.5" />
            Browse Courses
          </Link>
        </Button>
      </div>

      <UserProfileEditor
        title="Account Details"
        description="Your uploaded photo and name appear across course headers and certificates."
      />
    </div>
  );
}
