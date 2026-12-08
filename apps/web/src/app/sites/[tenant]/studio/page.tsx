'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Palette,
  Plus,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';

interface ManagedCourseSummary {
  _id: string;
  slug: string;
  title: string;
  category: string;
  status: string;
  total_lessons: number;
  total_enrollments: number;
}

export default function StudioOverviewPage() {
  const { tenant, theme, basePath } = useTenantContext();
  const { t } = useTenantCopy();
  const [courses, setCourses] = useState<ManagedCourseSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v1/courses/manage/list', {
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setCourses(data);
      })
      .finally(() => setLoading(false));
  }, [tenant.slug]);

  const publishedCount = courses.filter((c) => c.status === 'published').length;
  const totalEnrollments = courses.reduce(
    (sum, c) => sum + (c.total_enrollments || 0),
    0,
  );

  if (loading) {
    return <StudioPageSkeleton variant="dashboard" />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground sm:text-3xl">
            Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage courses, learners, and custom branding for{' '}
            <strong className="text-foreground">
              {theme.branding.brandName || tenant.name}
            </strong>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="outline">
            <Link href={withBasePath(basePath, '/studio/theme')}>
              <Palette className="h-4 w-4" /> Customize Brand
            </Link>
          </Button>
          <Button asChild>
            <Link href={withBasePath(basePath, '/studio/courses/new')}>
              <Plus className="h-4 w-4" /> Create {t('course.singular', 'Course')}
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total {t('course.plural', 'Courses')}</CardDescription>
            <CardTitle className="text-3xl">{courses.length}</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5 text-primary" /> Across all categories
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Published Live</CardDescription>
            <CardTitle className="text-3xl">{publishedCount}</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Visible in catalog
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Enrollments</CardDescription>
            <CardTitle className="text-3xl">{totalEnrollments}</CardTitle>
          </CardHeader>
          <CardContent className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="h-3.5 w-3.5 text-primary" /> Active learners
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Theme</CardDescription>
            <CardTitle className="text-xl capitalize">
              {theme.presetId || 'Custom'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            v{theme.version} · {theme.typography.headingFont}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent {t('course.plural', 'Courses')}</CardTitle>
            <CardDescription>
              Jump back into authoring or publish drafts to your academy.
            </CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href={withBasePath(basePath, '/studio/courses')}>
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading courses...</p>
          ) : courses.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-muted-foreground">
                No courses created yet. Start your first course in any subject.
              </p>
              <Button asChild size="sm" className="mt-4">
                <Link href={withBasePath(basePath, '/studio/courses/new')}>
                  <Plus className="h-4 w-4" /> Create First Course
                </Link>
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {courses.slice(0, 5).map((course) => (
                <div
                  key={course._id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">
                        {course.title}
                      </span>
                      <Badge
                        variant={
                          course.status === 'published' ? 'default' : 'outline'
                        }
                      >
                        {course.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {course.category} · {course.total_lessons} lessons ·{' '}
                      {course.total_enrollments} enrollments
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link
                      href={withBasePath(
                        basePath,
                        `/studio/courses/${course._id}`,
                      )}
                    >
                      Edit Curriculum
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
