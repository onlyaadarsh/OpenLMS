'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Code2,
  Download,
  FileText,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  X,
} from 'lucide-react';
import {
  CodingLanguage,
  LessonProgressStatus,
  LessonType,
} from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CourseAiTutor } from '@/components/learn/CourseAiTutor';
import { EnrollButton } from '@/components/courses/EnrollButton';
import { RichLessonRenderer } from '@/components/player/RichLessonRenderer';
import { ThemeModeToggle } from '@/components/tenant/SiteChrome';
import { UserProfileMenu } from '@/components/tenant/UserProfileMenu';
import {
  useTenantContext,
  useTenantCopy,
} from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
  withBasePath,
} from '@/lib/client/tenant-client';
import type { PublicCourseDetail } from '@/lib/server/tenant-api';
import { cn } from '@/lib/utils';

interface LessonAccessPayload {
  _id: string;
  title: string;
  type: LessonType;
  duration_seconds?: number;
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
  const [savedCodeByLesson, setSavedCodeByLesson] = useState<
    Record<string, string>
  >({});
  const [savedVideoPosByLesson, setSavedVideoPosByLesson] = useState<
    Record<string, number>
  >({});
  const [collapsedModules, setCollapsedModules] = useState<Set<string>>(
    new Set(),
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorExpanded, setTutorExpanded] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [accessStatusCode, setAccessStatusCode] = useState<number | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [savingProgress, setSavingProgress] = useState(false);

  const flatLessons = useMemo(() => {
    if (!detail) return [];
    return detail.modules.flatMap((m) => m.lessons);
  }, [detail]);

  const currentLessonIndex = useMemo(
    () => flatLessons.findIndex((l) => l._id === selectedLessonId),
    [flatLessons, selectedLessonId],
  );
  const previousLesson =
    currentLessonIndex > 0 ? flatLessons[currentLessonIndex - 1] : null;
  const nextLesson =
    currentLessonIndex >= 0 && currentLessonIndex + 1 < flatLessons.length
      ? flatLessons[currentLessonIndex + 1]
      : null;

  const selectLesson = useCallback((lessonId: string) => {
    if (!lessonId) return;
    setSelectedLessonId(lessonId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('lesson', lessonId);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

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

    const allLessons = courseData.modules.flatMap((m) => m.lessons);
    let completedSet = new Set<string>();
    let inProgressIds: string[] = [];

    const progressRes = await fetch(
      `/api/v1/enrollments/courses/${courseData.course._id}/progress`,
      { credentials: 'include', headers },
    );
    if (progressRes.ok) {
      const progressData = await progressRes.json();
      setIsEnrolled(Boolean(progressData.enrollment));
      setProgressPercent(progressData.enrollment?.progress_percent ?? 0);
      const list = Array.isArray(progressData.progress)
        ? progressData.progress
        : [];
      completedSet = new Set<string>(
        list
          .filter((p: any) => p.status === LessonProgressStatus.COMPLETED)
          .map((p: any) => String(p.lesson_id)),
      );
      setCompletedIds(completedSet);

      inProgressIds = list
        .filter((p: any) => p.status === LessonProgressStatus.IN_PROGRESS)
        .map((p: any) => String(p.lesson_id));

      const codeMap: Record<string, string> = {};
      const videoPosMap: Record<string, number> = {};
      for (const p of list) {
        if (p.code_submission) {
          codeMap[String(p.lesson_id)] = String(p.code_submission);
        }
        if (typeof p.watch_position_seconds === 'number' && p.watch_position_seconds > 0) {
          videoPosMap[String(p.lesson_id)] = Number(p.watch_position_seconds);
        }
      }
      setSavedCodeByLesson(codeMap);
      setSavedVideoPosByLesson(videoPosMap);
    }

    // Resume order priority:
    // 1) Explicit ?lesson=<id> query param (if valid in course)
    // 2) First incomplete lesson (so finishing lesson 3 resumes right at lesson 4!)
    // 3) Most recent in-progress lesson or first lesson fallback
    const queryLessonId =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('lesson')
        : null;
    const queryMatch =
      queryLessonId && allLessons.some((l) => l._id === queryLessonId)
        ? queryLessonId
        : null;

    const firstIncomplete =
      allLessons.find((l) => !completedSet.has(l._id))?._id ||
      inProgressIds[0] ||
      allLessons[allLessons.length - 1]?._id ||
      '';

    const targetLessonId = queryMatch || firstIncomplete;
    setSelectedLessonId((prev) => prev || targetLessonId);

    // Ensure the module holding the resumed lesson starts expanded
    const activeModule = courseData.modules.find((m) =>
      m.lessons.some((l) => l._id === targetLessonId),
    );
    if (activeModule) {
      setCollapsedModules((prev) => {
        if (!prev.has(activeModule._id)) return prev;
        const next = new Set(prev);
        next.delete(activeModule._id);
        return next;
      });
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

    const isStudioPreview =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('preview') === 'studio';
    const accessUrl = isStudioPreview
      ? `/api/v1/enrollments/courses/${courseId}/lessons/${selectedLessonId}/access?preview=studio`
      : `/api/v1/enrollments/courses/${courseId}/lessons/${selectedLessonId}/access`;

    fetch(accessUrl, {
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
    })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setLessonAccess(null);
          setAccessStatusCode(res.status);
          setAccessError(
            extractApiErrorMessage(
              err,
              'Sign in and enroll to unlock this lesson.',
            ),
          );
          return;
        }
        const data = (await res.json()) as LessonAccessPayload;
        if (active) {
          setAccessStatusCode(null);
          setLessonAccess(data);
        }
      })
      .catch(() => {
        if (active) setAccessError('Unable to load lesson content.');
      });

    return () => {
      active = false;
    };
  }, [detail?.course?._id, selectedLessonId, tenant.slug]);

  const sendProgressUpdate = async (
    payload: {
      status?: LessonProgressStatus;
      watchPositionSeconds?: number;
      quizScore?: number;
      codeSubmission?: string;
      codeLanguage?: string;
      passedTestCount?: number;
      totalTestCount?: number;
    },
    advanceOnComplete = false,
  ) => {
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
          body: JSON.stringify(payload),
        },
      );
      if (res.ok) {
        const updated = await res.json();
        setProgressPercent(
          updated.enrollment?.progress_percent ?? progressPercent,
        );
        if (payload.status === LessonProgressStatus.COMPLETED) {
          setCompletedIds((prev) => new Set(prev).add(selectedLessonId));
        }
        if (payload.codeSubmission !== undefined) {
          setSavedCodeByLesson((prev) => ({
            ...prev,
            [selectedLessonId]: payload.codeSubmission!,
          }));
        }
        if (advanceOnComplete && nextLesson) {
          selectLesson(nextLesson._id);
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
  const bannerUrl =
    lessonAccess?.content?.bannerSignedUrl ||
    lessonAccess?.content?.bannerImageUrl ||
    detail.course.thumbnail_url;
  const estMinutes = Math.max(
    1,
    Math.round(Number(lessonAccess?.duration_seconds || 300) / 60),
  );

  const toggleModuleCollapse = (moduleId: string) => {
    setCollapsedModules((prev) => {
      const next = new Set(prev);
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  };

  const renderLessonIcon = (type: string) => {
    if (type === 'video') return <PlayCircle className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'coding') return <Code2 className="h-3.5 w-3.5 shrink-0" />;
    if (type === 'rich') return <Layers className="h-3.5 w-3.5 shrink-0" />;
    return <FileText className="h-3.5 w-3.5 shrink-0" />;
  };

  const ringCircumference = 2 * Math.PI * 11;
  const ringOffset =
    ringCircumference - (progressPercent / 100) * ringCircumference;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Compact Focused Learning Header (No Storefront Nav) */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-13 max-w-[1440px] items-center justify-between gap-3 px-3 py-2 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? 'Hide syllabus' : 'Show syllabus'}
              title={sidebarOpen ? 'Hide syllabus' : 'Show syllabus'}
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </Button>

            <Link
              href={withBasePath(basePath, `/courses/${detail.course.slug}`)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              title={`Back to ${detail.course.title}`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Course</span>
            </Link>

            <h1 className="truncate font-heading text-sm font-semibold text-foreground sm:text-base">
              {detail.course.title}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div
              className="flex items-center gap-2 rounded-full border border-border bg-muted/40 px-2.5 py-1"
              title={`${completedIds.size} of ${flatLessons.length} lessons completed`}
            >
              <svg
                className="h-6 w-6 -rotate-90"
                viewBox="0 0 28 28"
                aria-hidden="true"
              >
                <circle
                  cx="14"
                  cy="14"
                  r="11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  className="text-muted/70"
                />
                <circle
                  cx="14"
                  cy="14"
                  r="11"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="text-primary transition-all duration-300"
                />
              </svg>
              <span className="text-xs font-semibold tabular-nums text-foreground">
                {progressPercent}%
              </span>
              <span className="hidden text-[11px] tabular-nums text-muted-foreground sm:inline">
                · {completedIds.size}/{flatLessons.length}
              </span>
            </div>
            <ThemeModeToggle />
            <UserProfileMenu />
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col items-start gap-5 px-3 py-4 sm:px-5 lg:flex-row">
        {/* Slim Sticky & Independently Scrollable Syllabus */}
        {sidebarOpen ? (
          <aside
            aria-label="Course syllabus"
            className={cn(
              'w-full shrink-0 space-y-2.5 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:w-[272px] lg:overflow-y-auto lg:pr-1',
              sidebarRight ? 'lg:order-2' : 'lg:order-1',
            )}
          >
            {detail.modules.map((mod, mIdx) => {
              const isCollapsed = collapsedModules.has(mod._id);
              return (
                <div
                  key={mod._id}
                  className="overflow-hidden rounded-lg border border-border bg-card"
                >
                  <button
                    type="button"
                    onClick={() => toggleModuleCollapse(mod._id)}
                    className="flex w-full items-center justify-between gap-2 bg-muted/40 px-3 py-2 text-left transition-colors hover:bg-muted/70"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-foreground">
                      <span className="truncate">
                        {mIdx + 1}. {mod.title}
                      </span>
                      {mod.is_free_preview &&
                      detail.course.access_type === 'paid' &&
                      !isEnrolled ? (
                        <Badge
                          variant="outline"
                          className="shrink-0 px-1 py-0 text-[9px]"
                        >
                          Free
                        </Badge>
                      ) : null}
                    </span>
                    {isCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                  </button>

                  {!isCollapsed ? (
                    <div className="divide-y divide-border/50">
                      {mod.lessons.map((lesson) => {
                        const active = lesson._id === selectedLessonId;
                        const completed = completedIds.has(lesson._id);
                        const isFreeItem =
                          Boolean(lesson.is_preview) ||
                          Boolean(mod.is_free_preview);
                        const isLocked =
                          !isEnrolled &&
                          !isFreeItem &&
                          detail.course.access_type !== 'free';

                        return (
                          <button
                            key={lesson._id}
                            type="button"
                            onClick={() => selectLesson(lesson._id)}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 border-l-2 px-2.5 py-2 text-left text-xs transition-colors',
                              active
                                ? 'border-l-primary bg-primary/10 font-semibold text-primary'
                                : 'border-l-transparent text-foreground hover:bg-muted/40',
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {completed ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              ) : isLocked ? (
                                <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              ) : (
                                <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                              )}
                              <span className="truncate">{lesson.title}</span>
                            </span>
                            <span className="ml-1 flex shrink-0 items-center gap-1 text-muted-foreground">
                              {!isEnrolled &&
                              isFreeItem &&
                              detail.course.access_type === 'paid' ? (
                                <span className="rounded border border-border px-1 text-[9px] font-medium text-primary">
                                  Free
                                </span>
                              ) : null}
                              {renderLessonIcon(lesson.type)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </aside>
        ) : null}

        {/* Right Main Lesson Content Canvas */}
        <section
          className={cn(
            'min-w-0 flex-1 space-y-6',
            sidebarRight ? 'lg:order-1' : 'lg:order-2',
          )}
        >
          {accessError ? (
            <Card variant={theme.components.cardVariant}>
              <CardContent className="mx-auto flex max-w-md flex-col items-center gap-4 py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Lock className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-heading text-lg font-semibold text-foreground">
                    {detail.course.access_type === 'paid'
                      ? 'Unlock Full Course Access'
                      : 'Enrollment Required'}
                  </h2>
                  <p className="text-sm text-muted-foreground">{accessError}</p>
                </div>

                <div className="w-full">
                  <EnrollButton
                    courseId={detail.course._id}
                    courseSlug={detail.course.slug}
                    accessType={detail.course.access_type}
                    price={detail.course.price}
                    currency={detail.course.currency}
                  />
                </div>

                {accessStatusCode === 401 ? (
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    shape={theme.components.buttonVariant}
                  >
                    <Link href={withBasePath(basePath, '/login')}>
                      Already purchased? Sign In
                    </Link>
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ) : lessonAccess ? (
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              {/* Top Rise-Style Jump Context Bar */}
              {previousLesson ? (
                <button
                  type="button"
                  onClick={() => selectLesson(previousLesson._id)}
                  className="flex w-full items-center justify-center gap-1.5 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                  <span>
                    {currentLessonIndex} of {flatLessons.length} —{' '}
                    {previousLesson.title}
                  </span>
                </button>
              ) : null}

              {/* Compact Lesson Hero Banner */}
              <div className="relative overflow-hidden border-b border-border">
                {bannerUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={bannerUrl}
                      alt={lessonAccess.title}
                      className="h-32 w-full object-cover sm:h-36"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/50 to-black/30" />
                  </>
                ) : (
                  <div className="h-32 w-full bg-gradient-to-br from-slate-900 via-primary/90 to-slate-800 sm:h-36" />
                )}

                <div className="absolute inset-0 flex flex-col justify-between p-4 text-white sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-white/85">
                      Lesson {Math.max(1, currentLessonIndex + 1)} of{' '}
                      {flatLessons.length}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-white/85">
                      <Clock className="h-3.5 w-3.5" /> {estMinutes} min
                    </span>
                  </div>

                  <div>
                    {lessonAccess.content.subtitle ? (
                      <p className="text-[11px] font-medium uppercase tracking-wider text-white/80">
                        {lessonAccess.content.subtitle}
                      </p>
                    ) : null}
                    <h2 className="mt-0.5 truncate font-heading text-lg font-bold leading-tight sm:text-2xl">
                      {lessonAccess.title}
                    </h2>
                  </div>
                </div>
              </div>

              {/* Scrollable Rich Multi-Block Lesson Page */}
              <div className="mx-auto max-w-4xl space-y-8 p-6 sm:p-8">
                <RichLessonRenderer
                  lessonType={lessonAccess.type}
                  lessonTitle={lessonAccess.title}
                  content={lessonAccess.content}
                  initialSavedCode={savedCodeByLesson[lessonAccess._id]}
                  initialVideoPositionSeconds={
                    savedVideoPosByLesson[lessonAccess._id] || 0
                  }
                  onSaveVideoProgress={(positionSeconds, durationSeconds) => {
                    if (!isEnrolled) return;
                    const watchedFraction =
                      durationSeconds > 0 ? positionSeconds / durationSeconds : 0;
                    const isAlreadyDone = completedIds.has(lessonAccess._id);
                    const nextStatus =
                      isAlreadyDone || watchedFraction >= 0.9
                        ? LessonProgressStatus.COMPLETED
                        : LessonProgressStatus.IN_PROGRESS;
                    setSavedVideoPosByLesson((prev) => ({
                      ...prev,
                      [lessonAccess._id]: positionSeconds,
                    }));
                    void sendProgressUpdate({
                      status: nextStatus,
                      watchPositionSeconds: Math.round(positionSeconds),
                    });
                  }}
                  onVideoEnded={() => {
                    if (!isEnrolled) return;
                    void sendProgressUpdate({
                      status: LessonProgressStatus.COMPLETED,
                      watchPositionSeconds: lessonAccess.duration_seconds || 0,
                    });
                  }}
                  onRefreshVideoStream={async (videoAssetId) => {
                    const isStudioPreview =
                      typeof window !== 'undefined' &&
                      new URLSearchParams(window.location.search).get('preview') ===
                        'studio';
                    const res = await fetch(
                      `/api/v1/videos/${encodeURIComponent(videoAssetId)}/stream-token`,
                      {
                        method: 'POST',
                        credentials: 'include',
                        headers: {
                          'Content-Type': 'application/json',
                          ...buildTenantClientHeaders(tenant.slug),
                        },
                        body: JSON.stringify({
                          courseId: detail.course._id,
                          lessonId: lessonAccess._id,
                          preview: isStudioPreview ? 'studio' : undefined,
                        }),
                      },
                    );
                    if (!res.ok) return null;
                    const refreshed = await res.json().catch(() => null);
                    return refreshed?.hlsStreamUrl || null;
                  }}
                  onSaveQuizScore={(scorePercent, passed) =>
                    sendProgressUpdate({
                      status: passed
                        ? LessonProgressStatus.COMPLETED
                        : LessonProgressStatus.IN_PROGRESS,
                      quizScore: scorePercent,
                    })
                  }
                  onSubmitCodingSolution={(sub) =>
                    sendProgressUpdate({
                      status: sub.allPassed
                        ? LessonProgressStatus.COMPLETED
                        : LessonProgressStatus.IN_PROGRESS,
                      quizScore: Math.round(
                        (sub.passedCount / Math.max(1, sub.totalCount)) * 100,
                      ),
                      codeSubmission: sub.code,
                      codeLanguage: sub.language,
                      passedTestCount: sub.passedCount,
                      totalTestCount: sub.totalCount,
                    })
                  }
                />

                {/* Lesson Completion Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-4">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <BookOpen className="h-4 w-4 text-primary" />
                    <span>
                      {completedIds.has(lessonAccess._id)
                        ? 'You completed this lesson!'
                        : 'Finish all sections above and continue to the next lesson.'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    onClick={() =>
                      sendProgressUpdate(
                        { status: LessonProgressStatus.COMPLETED },
                        true,
                      )
                    }
                    disabled={savingProgress}
                    shape={theme.components.buttonVariant}
                  >
                    {savingProgress
                      ? 'Saving...'
                      : completedIds.has(lessonAccess._id)
                        ? nextLesson
                          ? 'Completed ✓ — Next Lesson'
                          : 'Completed ✓'
                        : nextLesson
                          ? 'Mark Complete & Continue'
                          : 'Complete Lesson'}
                  </Button>
                </div>

                {/* Course Overview, Resources & Transcript Tabs */}
                <Tabs defaultValue="overview" className="pt-2">
                  <TabsList>
                    <TabsTrigger value="overview">Course Overview</TabsTrigger>
                    <TabsTrigger value="resources">
                      Resources ({lessonAccess.resources?.length || 0})
                    </TabsTrigger>
                    {lessonAccess.content.transcript ? (
                      <TabsTrigger value="transcript">Transcript</TabsTrigger>
                    ) : null}
                  </TabsList>

                  <TabsContent value="overview" className="pt-4">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {detail.course.description}
                    </p>
                  </TabsContent>

                  <TabsContent value="resources" className="pt-4">
                    {(lessonAccess.resources || []).length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No extra downloadable files attached to this lesson.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {lessonAccess.resources.map((res, rIdx) => (
                          <li
                            key={rIdx}
                            className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                          >
                            <span>{res.title}</span>
                            <a
                              href={res.signedUrl || res.urlOrKey}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                              <Download className="h-3.5 w-3.5" /> Download /
                              Open
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </TabsContent>

                  {lessonAccess.content.transcript ? (
                    <TabsContent value="transcript" className="pt-4">
                      <p className="whitespace-pre-line text-sm text-muted-foreground">
                        {lessonAccess.content.transcript}
                      </p>
                    </TabsContent>
                  ) : null}
                </Tabs>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* Floating Bottom-Right AI Study Tutor Trigger */}
      {!tutorOpen ? (
        <Button
          type="button"
          size="lg"
          onClick={() => setTutorOpen(true)}
          className="fixed bottom-6 right-6 z-40 rounded-full shadow-lg"
          aria-label="Open AI Study Tutor"
        >
          <Bot className="h-5 w-5" />
          <span>AI Study Tutor</span>
        </Button>
      ) : null}

      {/* Expandable Right-Hand Slide-Over AI Tutor Panel */}
      {tutorOpen ? (
        <aside
          aria-label="AI Study Tutor Panel"
          className={cn(
            'fixed inset-y-0 right-0 z-50 flex flex-col border-l border-border bg-card shadow-2xl transition-all duration-200',
            tutorExpanded ? 'w-full sm:w-[620px]' : 'w-full sm:w-[420px]',
          )}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold text-foreground">
                AI Study Tutor
              </span>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setTutorExpanded((v) => !v)}
                aria-label={tutorExpanded ? 'Shrink AI panel' : 'Expand AI panel'}
              >
                {tutorExpanded ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setTutorOpen(false)}
                aria-label="Close AI Study Tutor"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <CourseAiTutor
              courseId={String(detail.course._id)}
              courseTitle={String(detail.course.title || 'Course')}
              lessonId={lessonAccess?._id || selectedLessonId}
              lessonTitle={lessonAccess?.title}
              tenantSlug={tenant.slug}
              onSelectLesson={(targetId) => selectLesson(targetId)}
            />
          </div>
        </aside>
      ) : null}
    </div>
  );
}
