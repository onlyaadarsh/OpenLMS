'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  Circle,
  Download,
  FileText,
  PlayCircle,
  Lock,
} from 'lucide-react';
import { LessonProgressStatus, LessonType } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useTenantContext,
  useTenantCopy,
} from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';
import type { PublicCourseDetail } from '@/lib/server/tenant-api';
import { CourseAiTutor } from '@/components/learn/CourseAiTutor';
import { cn } from '@/lib/utils';

interface LessonAccessPayload {
  _id: string;
  title: string;
  type: LessonType;
  content: Record<string, any>;
  resources: Array<{
    title: string;
    kind: string;
    urlOrKey: string;
    signedUrl?: string;
  }>;
}

export default function CoursePlayerPage() {
  const params = useParams<{ courseSlug: string }>();
  const courseSlug = params?.courseSlug;
  const { tenant, theme, basePath } = useTenantContext();
  const { t } = useTenantCopy();

  const [detail, setDetail] = useState<PublicCourseDetail | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [lessonAccess, setLessonAccess] = useState<LessonAccessPayload | null>(
    null,
  );
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [progressPercent, setProgressPercent] = useState(0);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [savingProgress, setSavingProgress] = useState(false);

  const flatLessons = useMemo(() => {
    if (!detail) return [];
    return detail.modules.flatMap((m) => m.lessons);
  }, [detail]);

  const loadCourseAndProgress = useCallback(async () => {
    if (!courseSlug) return;
    const headers = buildTenantClientHeaders(tenant.slug);

    const courseRes = await fetch(
      `/api/v1/courses/${encodeURIComponent(courseSlug)}`,
      { headers },
    );
    if (!courseRes.ok) return;

    const courseData = (await courseRes.json()) as PublicCourseDetail;
    setDetail(courseData);

    const firstLessonId =
      courseData.modules[0]?.lessons[0]?._id || '';
    setSelectedLessonId((prev) => prev || firstLessonId);

    const progressRes = await fetch(
      `/api/v1/enrollments/courses/${courseData.course._id}/progress`,
      { credentials: 'include', headers },
    );
    if (progressRes.ok) {
      const progressData = await progressRes.json();
      setProgressPercent(progressData.enrollment?.progress_percent ?? 0);
      const done = new Set<string>(
        (progressData.progress || [])
          .filter(
            (p: any) => p.status === LessonProgressStatus.COMPLETED,
          )
          .map((p: any) => String(p.lesson_id)),
      );
      setCompletedIds(done);
    }
  }, [courseSlug, tenant.slug]);

  useEffect(() => {
    loadCourseAndProgress();
  }, [loadCourseAndProgress]);

  useEffect(() => {
    const courseId = detail?.course?._id;
    if (!courseId || !selectedLessonId) return;

    let active = true;
    setAccessError(null);

    fetch(
      `/api/v1/enrollments/courses/${courseId}/lessons/${selectedLessonId}/access`,
      {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      },
    )
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setLessonAccess(null);
          setAccessError(
            err.message || 'Sign in and enroll to unlock this lesson.',
          );
          return;
        }
        const data = (await res.json()) as LessonAccessPayload;
        if (active) setLessonAccess(data);
      })
      .catch(() => {
        if (active) setAccessError('Unable to load lesson content.');
      });

    return () => {
      active = false;
    };
  }, [detail?.course?._id, selectedLessonId, tenant.slug]);

  const handleMarkComplete = async () => {
    if (!detail?.course?._id || !selectedLessonId) return;
    setSavingProgress(true);
    try {
      const res = await fetch(
        `/api/v1/enrollments/courses/${detail.course._id}/lessons/${selectedLessonId}/progress`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...buildTenantClientHeaders(tenant.slug),
          },
          body: JSON.stringify({ status: LessonProgressStatus.COMPLETED }),
        },
      );
      if (res.ok) {
        const updated = await res.json();
        setProgressPercent(updated.enrollment?.progress_percent ?? progressPercent);
        setCompletedIds((prev) => new Set(prev).add(selectedLessonId));

        const currentIndex = flatLessons.findIndex(
          (l) => l._id === selectedLessonId,
        );
        if (currentIndex >= 0 && currentIndex + 1 < flatLessons.length) {
          setSelectedLessonId(flatLessons[currentIndex + 1]._id);
        }
      }
    } finally {
      setSavingProgress(false);
    }
  };

  if (!detail) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16 text-center text-sm text-muted-foreground">
        Loading {t('course.singular', 'course')} player...
      </div>
    );
  }

  const sidebarRight = theme.pages.player.sidebarPosition === 'right';

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <Link
            href={withBasePath(basePath, `/courses/${detail.course.slug}`)}
            className="text-xs font-medium text-primary hover:underline"
          >
            ← Back to {detail.course.title}
          </Link>
          <h1 className="mt-1 font-heading text-2xl font-bold text-foreground">
            {detail.course.title}
          </h1>
        </div>
        <div className="w-full max-w-xs space-y-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Course Progress</span>
            <span className="font-semibold text-foreground">
              {progressPercent}%
            </span>
          </div>
          <Progress value={progressPercent} aria-label="Course completion progress" />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <aside
          aria-label="Course syllabus"
          className={cn(
            'space-y-4 lg:col-span-4',
            sidebarRight ? 'lg:order-2' : 'lg:order-1',
          )}
        >
          {detail.modules.map((mod, mIdx) => (
            <Card key={mod._id} variant={theme.components.cardVariant}>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">
                  {mIdx + 1}. {mod.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {mod.lessons.map((lesson) => {
                  const active = lesson._id === selectedLessonId;
                  const completed = completedIds.has(lesson._id);
                  return (
                    <button
                      key={lesson._id}
                      type="button"
                      onClick={() => setSelectedLessonId(lesson._id)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-accent text-foreground',
                      )}
                    >
                      <span className="flex items-center gap-2 truncate">
                        {completed ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 opacity-60" />
                        )}
                        <span className="truncate">{lesson.title}</span>
                      </span>
                      <Badge
                        variant={active ? 'secondary' : 'outline'}
                        className="ml-2 shrink-0 text-[10px] uppercase"
                      >
                        {lesson.type}
                      </Badge>
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          ))}
        </aside>

        <section
          className={cn(
            'space-y-6 lg:col-span-8',
            sidebarRight ? 'lg:order-1' : 'lg:order-2',
          )}
        >
          {accessError ? (
            <Card variant={theme.components.cardVariant}>
              <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
                <Lock className="h-10 w-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{accessError}</p>
                <div className="flex gap-3">
                  <Button asChild shape={theme.components.buttonVariant}>
                    <Link
                      href={withBasePath(
                        basePath,
                        `/courses/${detail.course.slug}`,
                      )}
                    >
                      {t('cta.enroll', 'Enroll Now')}
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    shape={theme.components.buttonVariant}
                  >
                    <Link href={withBasePath(basePath, '/login')}>
                      Sign In
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : lessonAccess ? (
            <Card variant={theme.components.cardVariant}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
                <div>
                  <Badge variant="secondary" className="mb-1 uppercase">
                    {lessonAccess.type}
                  </Badge>
                  <CardTitle>{lessonAccess.title}</CardTitle>
                </div>
                <Button
                  type="button"
                  onClick={handleMarkComplete}
                  disabled={savingProgress}
                  shape={theme.components.buttonVariant}
                >
                  {savingProgress
                    ? 'Saving...'
                    : completedIds.has(lessonAccess._id)
                      ? 'Completed ✓'
                      : 'Mark Complete & Continue'}
                </Button>
              </CardHeader>

              <CardContent className="pt-6">
                {lessonAccess.type === LessonType.VIDEO ? (
                  <div className="space-y-4">
                    {lessonAccess.content.signedUrl ||
                    lessonAccess.content.externalUrl ? (
                      <video
                        controls
                        className="aspect-video w-full rounded-lg bg-black"
                        src={
                          lessonAccess.content.signedUrl ||
                          lessonAccess.content.externalUrl
                        }
                      >
                        {lessonAccess.content.captionsUrl ? (
                          <track
                            kind="captions"
                            src={lessonAccess.content.captionsUrl}
                            label="English captions"
                            default
                          />
                        ) : null}
                      </video>
                    ) : (
                      <div className="flex aspect-video items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <PlayCircle className="h-12 w-12" />
                      </div>
                    )}
                  </div>
                ) : null}

                {lessonAccess.type === LessonType.ARTICLE ? (
                  <div className="whitespace-pre-line text-sm leading-relaxed text-foreground">
                    {lessonAccess.content.markdown || 'No article content yet.'}
                  </div>
                ) : null}

                {lessonAccess.type === LessonType.DOCUMENT ? (
                  <div className="flex items-center justify-between rounded-lg border border-border p-4">
                    <div className="flex items-center gap-3">
                      <FileText className="h-6 w-6 text-primary" />
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {lessonAccess.content.fileName || lessonAccess.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Downloadable course material
                        </p>
                      </div>
                    </div>
                    {lessonAccess.content.signedUrl ? (
                      <Button asChild size="sm" shape={theme.components.buttonVariant}>
                        <a
                          href={lessonAccess.content.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Download className="h-4 w-4" /> Open File
                        </a>
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                <Tabs defaultValue="overview" className="mt-8">
                  <TabsList>
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="resources">
                      Resources ({lessonAccess.resources?.length || 0})
                    </TabsTrigger>
                    {lessonAccess.content.transcript ? (
                      <TabsTrigger value="transcript">Transcript</TabsTrigger>
                    ) : null}
                    <TabsTrigger value="ai_tutor">AI Tutor</TabsTrigger>
                  </TabsList>

                  <TabsContent value="overview">
                    <p className="text-sm text-muted-foreground">
                      {detail.course.description}
                    </p>
                  </TabsContent>

                  <TabsContent value="resources">
                    {!lessonAccess.resources?.length ? (
                      <p className="text-sm text-muted-foreground">
                        No attached resources for this lesson.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {lessonAccess.resources.map((res, idx) => (
                          <li
                            key={`${res.title}-${idx}`}
                            className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                          >
                            <span>{res.title}</span>
                            <a
                              href={res.signedUrl || res.urlOrKey}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-medium text-primary hover:underline"
                            >
                              Download / Open
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TabsContent>

                  {lessonAccess.content.transcript ? (
                    <TabsContent value="transcript">
                      <p className="whitespace-pre-line text-sm text-muted-foreground">
                        {lessonAccess.content.transcript}
                      </p>
                    </TabsContent>
                  ) : null}

                  <TabsContent value="ai_tutor">
                    <CourseAiTutor
                      courseId={String(detail.course._id)}
                      courseTitle={String(detail.course.title || 'Course')}
                      lessonId={lessonAccess._id}
                      lessonTitle={lessonAccess.title}
                      tenantSlug={tenant.slug}
                      onSelectLesson={(targetId) => setSelectedLessonId(targetId)}
                    />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          ) : null}
        </section>
      </div>
    </div>
  );
}
