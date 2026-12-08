'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useTenantContext } from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';

export default function StudioError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { basePath } = useTenantContext();

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center px-4 py-10">
      <Card className="w-full border-destructive/30 shadow-md">
        <CardHeader>
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <CardTitle className="text-lg">
            Unable to load Studio view
          </CardTitle>
          <CardDescription>
            {error?.message ||
              'An unexpected error occurred while rendering this Studio section.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error?.digest ? (
            <p className="font-mono text-xs text-muted-foreground">
              Reference: {error.digest}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => reset()}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Try Again
          </Button>
          <Button asChild variant="outline">
            <Link href={withBasePath(basePath, '/studio')}>
              Back to Overview
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
