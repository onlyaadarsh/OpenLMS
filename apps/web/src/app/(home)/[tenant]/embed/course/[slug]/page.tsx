import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { BookOpen, Clock, ExternalLink, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getPlanEntitlements } from '@openlms/types';
import { withBasePath } from '@/lib/client/tenant-client';
import {
  fetchPublicCourseDetail,
  fetchResolvedTenant,
} from '@/lib/server/tenant-api';

export default async function EmbedCourseWidgetPage({
  params,
}: {
  params: Promise<{ tenant: string; slug: string }>;
}) {
  const { tenant: tenantParam, slug } = await params;
  const headerList = await headers();
  const basePath = headerList.get('x-openlms-base-path') ?? '';

  const [tenant, detail] = await Promise.all([
    fetchResolvedTenant(tenantParam),
    fetchPublicCourseDetail(tenantParam, slug),
  ]);

  if (!tenant || !detail) {
    notFound();
  }

  const { course, modules } = detail;
  const showPoweredBy =
    !getPlanEntitlements(tenant.plan).featureFlags.brandingRemoval;
  const priceLabel =
    course.access_type === 'free'
      ? 'Free'
      : course.price
        ? `${course.currency || 'USD'} ${course.price}`
        : 'Paid';

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-xl rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="outline">{course.category || 'Course'}</Badge>
            <Badge>{priceLabel}</Badge>
          </div>
          <span className="text-xs font-medium text-muted-foreground">
            {tenant.name}
          </span>
        </div>

        <h1 className="mt-3 font-heading text-xl font-bold text-foreground">
          {course.title}
        </h1>
        {course.subtitle ? (
          <p className="mt-1 text-sm text-muted-foreground">{course.subtitle}</p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3.5 w-3.5 text-primary" /> {modules.length}{' '}
            modules
          </span>
          <span className="inline-flex items-center gap-1">
            <BookOpen className="h-3.5 w-3.5 text-primary" />{' '}
            {course.total_lessons || 0} lessons
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-primary" /> Self-paced
          </span>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
          {showPoweredBy ? (
            <span className="text-xs text-muted-foreground">
              Powered by ClassRoot
            </span>
          ) : null}
          <Button asChild size="sm">
            <Link
              href={withBasePath(basePath, `/courses/${course.slug}`)}
              target="_blank"
              rel="noreferrer"
            >
              View Course <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
