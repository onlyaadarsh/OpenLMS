'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  EyeOff,
  Globe,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  revalidateTenantStorefront,
  withBasePath,
} from '@/lib/client/tenant-client';
import { useTenantUsage } from '@/lib/client/tenant-usage';

interface ManagedCourse {
  _id: string;
  slug: string;
  title: string;
  category: string;
  status: string;
  access_type: string;
  price: number;
  currency: string;
  total_lessons: number;
  total_enrollments: number;
}

export default function StudioCoursesListPage() {
  const { tenant, basePath } = useTenantContext();
  const { t } = useTenantCopy();
  const { courseLimitReached, refreshUsage } = useTenantUsage(tenant.slug);
  const [courses, setCourses] = useState<ManagedCourse[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ManagedCourse | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/courses/manage/list', {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setCourses(data);
      }
    } finally {
      setLoading(false);
    }
  }, [tenant.slug]);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const handlePublish = async (courseId: string, title: string) => {
    const res = await fetch(`/api/v1/courses/${courseId}/publish`, {
      method: 'POST',
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
    });
    if (res.ok) {
      await revalidateTenantStorefront(tenant.slug, tenant.host);
      setMessage(`Published "${title}" to your live catalog.`);
      await loadCourses();
    }
  };

  const handleUnpublish = async (courseId: string, title: string) => {
    const res = await fetch(`/api/v1/courses/${courseId}/unpublish`, {
      method: 'POST',
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
    });
    if (res.ok) {
      await revalidateTenantStorefront(tenant.slug, tenant.host);
      setMessage(`Moved "${title}" to private draft (hidden from catalog).`);
      await loadCourses();
    }
  };

  const handleConfirmSoftDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/courses/${deleteTarget._id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      });
      if (res.ok) {
        const deletedTitle = deleteTarget.title;
        setDeleteTarget(null);
        await revalidateTenantStorefront(tenant.slug, tenant.host);
        setMessage(
          `Moved "${deletedTitle}" to Trash. Restore or permanently delete it from Studio Settings.`,
        );
        await Promise.all([loadCourses(), refreshUsage()]);
      }
    } finally {
      setDeleting(false);
    }
  };

  const filtered = courses.filter(
    (c) =>
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.category.toLowerCase().includes(search.toLowerCase()),
  );

  if (loading) {
    return <StudioPageSkeleton variant="table" />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            {t('course.plural', 'Courses')} Directory
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage drafts, curriculum modules, and published offerings.
          </p>
        </div>

        {courseLimitReached ? (
          <Button
            type="button"
            disabled
            title="Course limit reached for your current plan. Upgrade to create more courses."
          >
            <Lock className="h-4 w-4" /> Create {t('course.singular', 'Course')}
          </Button>
        ) : (
          <Button asChild>
            <Link href={withBasePath(basePath, '/studio/courses/new')}>
              <Plus className="h-4 w-4" /> Create {t('course.singular', 'Course')}
            </Link>
          </Button>
        )}
      </div>

      {message ? (
        <div className="rounded-lg border border-border bg-primary/10 px-4 py-2.5 text-sm text-foreground">
          {message}
        </div>
      ) : null}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">
            All {t('course.plural', 'Courses')} ({filtered.length})
          </CardTitle>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by title or category..."
              className="pl-9"
              aria-label="Filter courses"
            />
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <p className="py-6 text-sm text-muted-foreground">
              Loading courses...
            </p>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center">
              <p className="text-sm text-muted-foreground">
                No matching courses found.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="py-3 pr-4 font-medium">Course</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Lessons</th>
                    <th className="px-4 py-3 font-medium">Enrollments</th>
                    <th className="py-3 pl-4 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((course) => (
                    <tr key={course._id} className="hover:bg-muted/30">
                      <td className="py-3.5 pr-4">
                        <p className="font-medium text-foreground">
                          {course.title}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          /{course.slug}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground">
                        {course.category}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={
                            course.status === 'published' ? 'default' : 'outline'
                          }
                        >
                          {course.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground">
                        {course.total_lessons}
                      </td>
                      <td className="px-4 py-3.5 text-muted-foreground">
                        {course.total_enrollments}
                      </td>
                      <td className="py-3.5 pl-4">
                        <div className="flex items-center justify-end gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link
                              href={withBasePath(
                                basePath,
                                `/studio/courses/${course._id}`,
                              )}
                            >
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Link>
                          </Button>
                          {course.status !== 'published' ? (
                            <Button
                              size="sm"
                              onClick={() =>
                                handlePublish(course._id, course.title)
                              }
                            >
                              <Globe className="h-3.5 w-3.5" /> Publish
                            </Button>
                          ) : (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handleUnpublish(course._id, course.title)
                                }
                              >
                                <EyeOff className="h-3.5 w-3.5" /> Make Private
                              </Button>
                              <Button asChild size="sm" variant="ghost">
                                <Link
                                  href={withBasePath(
                                    basePath,
                                    `/courses/${course.slug}`,
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Link>
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeleteTarget(course)}
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            aria-label={`Delete ${course.title}`}
                            title="Move to Trash"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move program to Trash?</DialogTitle>
            <DialogDescription>
              <strong className="text-foreground">{deleteTarget?.title}</strong>{' '}
              will be hidden from the catalog and moved to Trash. You can restore
              it or permanently delete it anytime from{' '}
              <Link
                href={withBasePath(basePath, '/studio/settings#trash')}
                className="font-medium text-primary hover:underline"
              >
                Studio Settings
              </Link>
              .
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleConfirmSoftDelete()}
            >
              {deleting ? 'Moving to Trash...' : 'Move to Trash'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
