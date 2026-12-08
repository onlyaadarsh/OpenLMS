'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpen, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  useTenantContext,
  useTenantCopy,
} from '@/components/tenant/TenantContext';
import { withBasePath } from '@/lib/client/tenant-client';
import type { PublicCourseItem } from '@/lib/server/tenant-api';

export function CourseCard({ course }: { course: PublicCourseItem }) {
  const { theme, basePath } = useTenantContext();
  const { t } = useTenantCopy();
  const { catalog } = theme.pages;
  const { cardVariant, buttonVariant } = theme.components;

  const priceLabel =
    course.access_type === 'free' || course.price === 0
      ? 'Free'
      : new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: course.currency || 'USD',
        }).format(course.price);

  return (
    <Card
      variant={cardVariant}
      className="group flex flex-col justify-between overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      <div>
        <div className="relative aspect-video w-full overflow-hidden bg-muted">
          {course.thumbnail_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={course.thumbnail_url}
              alt={course.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-muted to-accent/20 text-primary">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/20 bg-background/80 shadow-sm backdrop-blur-sm">
                <BookOpen className="h-7 w-7" />
              </div>
            </div>
          )}
        </div>

        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary">{course.category || 'General'}</Badge>
            {catalog.showPrice ? (
              <span className="text-sm font-semibold text-foreground">
                {priceLabel}
              </span>
            ) : null}
          </div>
          <CardTitle className="mt-1 line-clamp-2">{course.title}</CardTitle>
          <CardDescription className="line-clamp-2">
            {course.subtitle || course.description}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {catalog.showTags && course.tags?.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {course.tags.slice(0, 3).map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null}

          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <BookOpen className="h-3.5 w-3.5" />
              {course.total_lessons} {t('lesson.plural', 'Lessons')}
            </span>
            {catalog.showEnrollmentCount ? (
              <span className="inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {course.total_enrollments} {t('learner.plural', 'Learners')}
              </span>
            ) : null}
          </div>
        </CardContent>
      </div>

      <CardFooter>
        <Button
          asChild
          className="w-full"
          shape={buttonVariant}
        >
          <Link href={withBasePath(basePath, `/courses/${course.slug}`)}>
            View {t('course.singular', 'Course')}
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
