import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import {
  fetchPublicCatalog,
  fetchPublicThemeBundle,
  fetchResolvedTenant,
} from '@/lib/server/tenant-api';
import { resolveTenantBaseUrl } from '@/lib/server/seo';
import { CourseCard } from '@/components/courses/CourseCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { withBasePath } from '@/lib/client/tenant-client';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string }>;
}): Promise<Metadata> {
  const { tenant: tenantParam } = await params;
  const reqHeaders = await headers();
  const basePath = reqHeaders.get('x-openlms-base-path') || '';

  const [tenant, themeBundle] = await Promise.all([
    fetchResolvedTenant(tenantParam),
    fetchPublicThemeBundle(tenantParam),
  ]);

  const brandName = themeBundle?.theme.branding.brandName || tenant?.name || 'Academy';
  const catalogLabel = themeBundle?.copy['course.plural'] || 'Courses';
  const origin = resolveTenantBaseUrl({
    requestHeaders: reqHeaders,
    tenantHost: tenant?.host,
    basePath,
  });

  return {
    title: catalogLabel,
    description: `Browse all published ${catalogLabel.toLowerCase()} at ${brandName}.`,
    alternates: {
      canonical: `${origin}/courses`,
    },
  };
}

export default async function TenantCatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ category?: string; search?: string; accessType?: string }>;
}) {
  const { tenant } = await params;
  const query = await searchParams;
  const reqHeaders = await headers();
  const basePath = reqHeaders.get('x-openlms-base-path') || '';

  const [themeBundle, catalog] = await Promise.all([
    fetchPublicThemeBundle(tenant),
    fetchPublicCatalog(tenant, {
      category: query.category,
      search: query.search,
      accessType: query.accessType,
      limit: 24,
    }),
  ]);

  const copy = themeBundle?.copy ?? {};
  const catalogTitle = copy['course.plural'] || 'Courses';
  const layoutMode = themeBundle?.theme.pages.catalog.defaultLayout || 'grid';

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-12">
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
        <div>
          <h1 className="font-heading text-3xl font-bold text-foreground">
            {catalogTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {catalog.pagination.total} published{' '}
            {catalog.pagination.total === 1
              ? (copy['course.singular'] || 'course').toLowerCase()
              : catalogTitle.toLowerCase()}
          </p>
        </div>

        <form
          method="GET"
          action={withBasePath(basePath, '/courses')}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            name="search"
            defaultValue={query.search || ''}
            placeholder={`Search ${catalogTitle.toLowerCase()}...`}
            className="w-60"
            aria-label="Search courses"
          />
          <Button type="submit" variant="secondary">
            Filter
          </Button>
          {(query.search || query.category || query.accessType) ? (
            <Button asChild variant="ghost" size="sm">
              <Link href={withBasePath(basePath, '/courses')}>Reset</Link>
            </Button>
          ) : null}
        </form>
      </div>

      {catalog.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-12 text-center">
          <p className="text-sm text-muted-foreground">
            {copy['catalog.empty'] || 'No courses are published yet.'}
          </p>
        </div>
      ) : (
        <div
          className={
            layoutMode === 'list'
              ? 'flex flex-col gap-4'
              : 'grid gap-6 sm:grid-cols-2 lg:grid-cols-3'
          }
        >
          {catalog.items.map((course) => (
            <CourseCard key={course._id} course={course} />
          ))}
        </div>
      )}
    </div>
  );
}
