import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  BookOpen,
  Code2,
  FileText,
  Layers,
  Lock,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import { formatLessonTypeLabel } from '@/lib/lesson-format';
import {
  fetchPublicCourseDetail,
  fetchPublicThemeBundle,
  fetchResolvedTenant,
} from '@/lib/server/tenant-api';
import {
  buildCourseJsonLd,
  resolveTenantBaseUrl,
  serializeJsonLdSafe,
} from '@/lib/server/seo';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EnrollButton } from '@/components/courses/EnrollButton';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string; slug: string }>;
}): Promise<Metadata> {
  const { tenant: tenantParam, slug } = await params;
  const reqHeaders = await headers();
  const basePath = reqHeaders.get('x-openlms-base-path') || '';

  const [detail, themeBundle, tenant] = await Promise.all([
    fetchPublicCourseDetail(tenantParam, slug),
    fetchPublicThemeBundle(tenantParam),
    fetchResolvedTenant(tenantParam),
  ]);

  if (!detail) {
    return { title: 'Course Not Found' };
  }

  const brandName =
    themeBundle?.theme.branding.brandName || tenant?.name || 'OpenLMS';
  const origin = resolveTenantBaseUrl({
    requestHeaders: reqHeaders,
    tenantHost: tenant?.host,
    basePath,
  });
  const canonicalUrl = `${origin}/courses/${detail.course.slug}`;
  const description =
    detail.course.subtitle || detail.course.description.slice(0, 160);

  return {
    title: detail.course.title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: 'website',
      title: `${detail.course.title} — ${brandName}`,
      description,
      url: canonicalUrl,
      images: detail.course.thumbnail_url
        ? [{ url: detail.course.thumbnail_url, alt: detail.course.title }]
        : undefined,
    },
  };
}

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ tenant: string; slug: string }>;
}) {
  const { tenant, slug } = await params;
  const reqHeaders = await headers();
  const basePath = reqHeaders.get('x-openlms-base-path') || '';

  const [detail, themeBundle, resolvedTenant] = await Promise.all([
    fetchPublicCourseDetail(tenant, slug),
    fetchPublicThemeBundle(tenant),
    fetchResolvedTenant(tenant),
  ]);

  if (!detail) {
    notFound();
  }

  const { course, modules } = detail;
  const copy = themeBundle?.copy ?? {};
  const brandName =
    themeBundle?.theme.branding.brandName || resolvedTenant?.name || 'OpenLMS';
  const origin = resolveTenantBaseUrl({
    requestHeaders: reqHeaders,
    tenantHost: resolvedTenant?.host,
    basePath,
  });
  const jsonLd = buildCourseJsonLd({
    course,
    brandName,
    courseUrl: `${origin}/courses/${course.slug}`,
  });

  return (
    <div className="mx-auto max-w-6xl px-6 py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLdSafe(jsonLd) }}
      />
      <div className="grid gap-10 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{course.category || 'General'}</Badge>
              <Badge variant="outline">{course.level}</Badge>
              <Badge variant="muted">{course.language.toUpperCase()}</Badge>
            </div>
            <h1 className="font-heading text-3xl font-bold text-foreground sm:text-4xl">
              {course.title}
            </h1>
            {course.subtitle ? (
              <p className="text-lg text-muted-foreground">{course.subtitle}</p>
            ) : null}
          </div>

          <div className="space-y-3">
            <h2 className="font-heading text-xl font-semibold text-foreground">
              About this {copy['course.singular'] || 'Course'}
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
              {course.description}
            </p>
          </div>

          <div className="space-y-4">
            <h2 className="font-heading text-xl font-semibold text-foreground">
              Curriculum ({modules.length} {copy['chapter.plural'] || 'Modules'})
            </h2>

            <div className="space-y-4">
              {modules.map((mod, idx) => (
                <Card key={mod._id} variant={themeBundle?.theme.components.cardVariant}>
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        {idx + 1}. {mod.title}
                      </CardTitle>
                      {mod.is_free_preview ? (
                        <Badge variant="secondary">
                          {copy['cta.preview'] || 'Free Preview'}
                        </Badge>
                      ) : null}
                    </div>
                    {mod.description ? (
                      <p className="text-xs text-muted-foreground">
                        {mod.description}
                      </p>
                    ) : null}
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {mod.lessons.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No lessons added yet.
                      </p>
                    ) : (
                      mod.lessons.map((lesson) => {
                        const isFreeAccess =
                          Boolean(lesson.is_preview) ||
                          Boolean(mod.is_free_preview) ||
                          course.access_type === 'free';
                        const lessonHref = `${basePath}/learn/${course.slug}?lesson=${encodeURIComponent(lesson._id)}`;
                        const rowContent = (
                          <>
                            <div className="flex items-center gap-2.5">
                              {lesson.type === 'video' ? (
                                <PlayCircle className="h-4 w-4 text-primary" />
                              ) : lesson.type === 'coding' ? (
                                <Code2 className="h-4 w-4 text-emerald-600" />
                              ) : lesson.type === 'rich' ? (
                                <Layers className="h-4 w-4 text-primary" />
                              ) : (
                                <FileText className="h-4 w-4 text-muted-foreground" />
                              )}
                              <span>{lesson.title}</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span>{formatLessonTypeLabel(lesson.type)}</span>
                              {lesson.is_preview || mod.is_free_preview ? (
                                <Badge variant="outline">Free Preview</Badge>
                              ) : course.access_type === 'free' ? (
                                <Badge variant="outline">Open</Badge>
                              ) : (
                                <Lock className="h-3.5 w-3.5" />
                              )}
                            </div>
                          </>
                        );

                        return isFreeAccess ? (
                          <Link
                            key={lesson._id}
                            href={lessonHref}
                            className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2 text-sm transition-colors hover:border-primary/40 hover:bg-muted/30"
                          >
                            {rowContent}
                          </Link>
                        ) : (
                          <div
                            key={lesson._id}
                            className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2 text-sm text-muted-foreground"
                          >
                            {rowContent}
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>

        <aside className="lg:col-span-1">
          <Card
            variant={themeBundle?.theme.components.cardVariant}
            className="sticky top-24"
          >
            <CardHeader>
              <CardTitle>Start Learning</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2 text-sm text-muted-foreground">
                <p className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" />
                  {course.total_lessons} {copy['lesson.plural'] || 'Lessons'}
                </p>
                {course.certificate_enabled ? (
                  <p className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Includes {copy['certificate.title'] || 'Certificate'}
                  </p>
                ) : null}
              </div>

              <EnrollButton
                courseId={course._id}
                courseSlug={course.slug}
                accessType={course.access_type}
                price={course.price}
                currency={course.currency}
                firstPreviewLessonId={
                  modules
                    .flatMap((m) =>
                      m.lessons
                        .filter(
                          (l) => Boolean(l.is_preview) || Boolean(m.is_free_preview),
                        )
                        .map((l) => l._id),
                    )[0] || null
                }
              />
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
