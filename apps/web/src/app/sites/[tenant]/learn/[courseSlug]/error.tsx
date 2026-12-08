'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';

export default function LearnCourseError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { basePath } = useTenantContext();

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md items-center px-6">
      <Card className="w-full border-destructive/30 shadow-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <CardTitle className="text-lg">Could not load course</CardTitle>
          <CardDescription>
            {error?.message ||
              'Something went wrong while loading this learning session.'}
          </CardDescription>
        </CardHeader>
        <CardFooter className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => reset()}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Retry
          </Button>
          <Button asChild variant="outline">
            <Link href={withBasePath(basePath, '/courses')}>
              Browse Catalog
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
