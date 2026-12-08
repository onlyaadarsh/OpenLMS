'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Code2,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Lock,
  Pencil,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CourseAccessType } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CurrencySelect } from '@/components/ui/currency-select';
import {
  buildLessonContentPayload,
  createEmptyLessonDraft,
  type EditableLessonDraft,
  hydrateDraftFromLesson,
  LessonBlockBuilder,
} from '@/components/studio/LessonBlockBuilder';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';
import { formatLessonTypeLabel } from '@/lib/lesson-format';
import type { PublicCourseDetail } from '@/lib/server/tenant-api';
import { cn } from '@/lib/utils';

export default function StudioCourseEditorPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId;
  const { tenant, basePath } = useTenantContext();
  const { t } = useTenantCopy();

  const [detail, setDetail] = useState<PublicCourseDetail | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [moduleTitle, setModuleTitle] = useState('');
  const [draft, setDraft] = useState<EditableLessonDraft>(() =>
    createEmptyLessonDraft(''),
  );
  const [savingLesson, setSavingLesson] = useState(false);
  const [ragChunkCount, setRagChunkCount] = useState<number | null>(null);
  const [indexingRag, setIndexingRag] = useState(false);

  const [pricingOpen, setPricingOpen] = useState(false);
  const [accessType, setAccessType] = useState<CourseAccessType>(
    CourseAccessType.FREE,
  );
  const [price, setPrice] = useState('0');
  const [currency, setCurrency] = useState('USD');
  const [certificateEnabled, setCertificateEnabled] = useState(true);
  const [savingCourseSettings, setSavingCourseSettings] = useState(false);

  const tenantHeaders = buildTenantClientHeaders(tenant.slug);

  const loadRagStatus = useCallback(async () => {
    if (!courseId) return;
    const res = await fetch(`/api/v1/ai/rag/status/${courseId}`, {
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (typeof data.chunkCount === 'number') {
        setRagChunkCount(data.chunkCount);
      }
    }
  }, [courseId, tenant.slug]);

  const loadCourse = useCallback(async () => {
    if (!courseId) return;
    const res = await fetch(`/api/v1/courses/manage/${courseId}`, {
      credentials: 'include',
      headers: buildTenantClientHeaders(tenant.slug),
    });
    if (!res.ok) {
      setError('Unable to load course details.');
      return;
    }
    const data = (await res.json()) as PublicCourseDetail;
    setDetail(data);
    setAccessType(
      (data.course.access_type as CourseAccessType) || CourseAccessType.FREE,
    );
    setPrice(String(data.course.price ?? 0));
    setCurrency(
      data.course.currency || tenant.settings.defaultCurrency || 'USD',
    );
    setCertificateEnabled(data.course.certificate_enabled !== false);
    setDraft((prev) =>
      prev.moduleId
        ? prev
        : createEmptyLessonDraft(data.modules[0]?._id || ''),
    );
  }, [courseId, tenant.settings.defaultCurrency, tenant.slug]);

  useEffect(() => {
    loadCourse();
    loadRagStatus();
  }, [loadCourse, loadRagStatus]);

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || !moduleTitle.trim()) return;
    setError(null);
    const res = await fetch(`/api/v1/courses/${courseId}/modules`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...tenantHeaders },
      body: JSON.stringify({ title: moduleTitle.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message || 'Unable to create module.');
      return;
    }
    setModuleTitle('');
    setDraft((prev) => ({ ...prev, moduleId: data._id }));
    setStatusMessage(`Added module "${data.title}".`);
    await loadCourse();
  };

  const handleDeleteModule = async (moduleId: string) => {
    if (!courseId) return;
    await fetch(`/api/v1/courses/${courseId}/modules/${moduleId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: tenantHeaders,
    });
    await loadCourse();
  };

  const handleSelectLessonForEdit = async (
    moduleId: string,
    lesson: Record<string, any>,
  ) => {
    if (!courseId) return;
    setError(null);
    // Fetch hydrated asset URLs for banner/image blocks when instructor edits
    const accessRes = await fetch(
      `/api/v1/enrollments/courses/${courseId}/lessons/${lesson._id}/access?preview=studio`,
      {
        credentials: 'include',
        headers: tenantHeaders,
      },
    );
    if (accessRes.ok) {
      const hydrated = await accessRes.json();
      setDraft(hydrateDraftFromLesson(moduleId, hydrated));
      return;
    }
    setDraft(hydrateDraftFromLesson(moduleId, lesson));
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || !draft.moduleId) {
      setError('Select or create a module first.');
      return;
    }

    setError(null);
    setSavingLesson(true);
    try {
      const content = buildLessonContentPayload(draft);
      const isEdit = Boolean(draft._id);
      const url = isEdit
        ? `/api/v1/courses/${courseId}/lessons/${draft._id}`
        : `/api/v1/courses/${courseId}/modules/${draft.moduleId}/lessons`;

      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...tenantHeaders },
        body: JSON.stringify({
          title: draft.title.trim(),
          durationSeconds: Math.max(60, draft.durationMinutes * 60),
          isPreview: draft.isPreview,
          isMandatory: true,
          content,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to save lesson.');
        return;
      }

      setStatusMessage(
        isEdit
          ? `Saved updates to lesson "${data.title}".`
          : `Added lesson "${data.title}" cleanly.`,
      );
      if (!isEdit) {
        setDraft(createEmptyLessonDraft(draft.moduleId));
      }
      await Promise.all([loadCourse(), loadRagStatus()]);
    } finally {
      setSavingLesson(false);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!courseId) return;
    await fetch(`/api/v1/courses/${courseId}/lessons/${lessonId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: tenantHeaders,
    });
    if (draft._id === lessonId) {
      setDraft(createEmptyLessonDraft(draft.moduleId));
    }
    await Promise.all([loadCourse(), loadRagStatus()]);
  };

  const handleMoveModule = async (index: number, delta: -1 | 1) => {
    if (!courseId || !detail) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= detail.modules.length) return;
    const reordered = [...detail.modules];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const orderedIds = reordered.map((m) => m._id);

    const res = await fetch(`/api/v1/courses/${courseId}/modules/reorder`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...tenantHeaders },
      body: JSON.stringify({ orderedIds }),
    });
    if (res.ok) {
      setStatusMessage('Updated module sequence.');
      await loadCourse();
    }
  };

  const handleMoveLesson = async (
    moduleId: string,
    lessons: Array<{ _id: string }>,
    index: number,
    delta: -1 | 1,
  ) => {
    if (!courseId) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= lessons.length) return;
    const reordered = [...lessons];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    const orderedIds = reordered.map((l) => l._id);

    const res = await fetch(
      `/api/v1/courses/${courseId}/modules/${moduleId}/lessons/reorder`,
      {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...tenantHeaders },
        body: JSON.stringify({ orderedIds }),
      },
    );
    if (res.ok) {
      setStatusMessage('Updated lesson sequence.');
      await loadCourse();
    }
  };

  const handleIndexCourseRag = async () => {
    if (!courseId) return;
    setError(null);
    setIndexingRag(true);
    try {
      const res = await fetch('/api/v1/ai/rag/index-course', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...tenantHeaders },
        body: JSON.stringify({ courseId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to index course content.');
        return;
      }
      setRagChunkCount(Number(data.chunksStored || 0));
      setStatusMessage(
        `Indexed ${data.chunksStored || 0} knowledge chunks across ${data.lessonsProcessed || 0} lessons for AI Study Tutor.`,
      );
    } finally {
      setIndexingRag(false);
    }
  };

  const handleSaveCoursePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) return;
    setError(null);
    setStatusMessage(null);

    const numericPrice = Number(price);
    if (
      accessType === CourseAccessType.PAID &&
      (!Number.isFinite(numericPrice) || numericPrice <= 0)
    ) {
      setError('Paid courses must have a price greater than 0.');
      return;
    }

    setSavingCourseSettings(true);
    try {
      const res = await fetch(`/api/v1/courses/${courseId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...tenantHeaders },
        body: JSON.stringify({
          accessType,
          price: accessType === CourseAccessType.PAID ? numericPrice : 0,
          currency: currency.trim().toUpperCase() || 'USD',
          certificateEnabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to update pricing & access settings.');
        return;
      }
      setStatusMessage('Course pricing & access rules updated.');
      await loadCourse();
    } finally {
      setSavingCourseSettings(false);
    }
  };

  const handleToggleModuleFreePreview = async (
    moduleId: string,
    currentFree: boolean,
  ) => {
    if (!courseId) return;
    setError(null);
    const res = await fetch(`/api/v1/courses/${courseId}/modules/${moduleId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...tenantHeaders },
      body: JSON.stringify({ isFreePreview: !currentFree }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.message || 'Unable to update chapter preview setting.');
      return;
    }
    setStatusMessage(
      !currentFree
        ? 'Marked chapter as Free Preview (accessible without purchase).'
        : 'Marked chapter as gated (requires enrollment / payment).',
    );
    await loadCourse();
  };

  const handlePublish = async () => {
    if (!courseId) return;
    const res = await fetch(`/api/v1/courses/${courseId}/publish`, {
      method: 'POST',
      credentials: 'include',
      headers: tenantHeaders,
    });
    if (res.ok) {
      setStatusMessage('Course is now published live!');
      await Promise.all([loadCourse(), loadRagStatus()]);
    }
  };

  if (!detail) {
    return <StudioPageSkeleton variant="split" />;
  }

  const course = detail.course as Record<string, any>;

  const renderLessonIcon = (type: string) => {
    if (type === 'video') return <PlayCircle className="h-4 w-4 text-primary" />;
    if (type === 'coding') return <Code2 className="h-4 w-4 text-emerald-600" />;
    if (type === 'rich') return <Layers className="h-4 w-4 text-primary" />;
    return <FileText className="h-4 w-4 text-muted-foreground" />;
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <Link
            href={withBasePath(basePath, '/studio/courses')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to{' '}
            {t('course.plural', 'Courses')}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold text-foreground">
              {course.title}
            </h1>
            <Badge
              variant={course.status === 'published' ? 'default' : 'outline'}
            >
              {course.status}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {course.category} · {detail.modules.length} modules ·{' '}
            {course.total_lessons} lessons ·{' '}
            {course.access_type === 'paid'
              ? `Paid (${course.currency} ${course.price})`
              : course.access_type === 'invite_only'
                ? 'Invite Only'
                : 'Free'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={pricingOpen ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => setPricingOpen((prev) => !prev)}
          >
            <CreditCard className="mr-1.5 h-3.5 w-3.5" />
            Pricing &amp; Access
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleIndexCourseRag}
            disabled={indexingRag}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {indexingRag
              ? 'Indexing...'
              : `Index AI Tutor${ragChunkCount !== null ? ` (${ragChunkCount})` : ''}`}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link
              href={withBasePath(basePath, `/learn/${course.slug}?preview=studio`)}
              target="_blank"
              rel="noreferrer"
            >
              Preview Player <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
          {course.status === 'published' ? (
            <Button asChild variant="outline" size="sm">
              <Link
                href={withBasePath(basePath, `/courses/${course.slug}`)}
                target="_blank"
                rel="noreferrer"
              >
                View Live <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          ) : (
            <Button size="sm" onClick={handlePublish}>
              <Globe className="h-4 w-4" /> Publish Live
            </Button>
          )}
        </div>
      </div>

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-primary/10 px-4 py-2.5 text-sm">
          <CheckCircle2 className="h-4 w-4 text-primary" />
          {statusMessage}
        </div>
      ) : null}

      {error ? (
        <div
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {pricingOpen ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Course Pricing &amp; Enrollment Rules
            </CardTitle>
            <CardDescription>
              Set whether learners enroll for free or pay to unlock. Even on
              paid courses, you can mark specific chapters or lessons as Free
              Preview below.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSaveCoursePricing}
              className="grid gap-4 sm:grid-cols-4 sm:items-end"
            >
              <div className="space-y-1.5">
                <Label htmlFor="course-access-type">Access Mode</Label>
                <Select
                  value={accessType}
                  onValueChange={(value) =>
                    setAccessType(value as CourseAccessType)
                  }
                >
                  <SelectTrigger id="course-access-type">
                    <SelectValue placeholder="Access mode" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={CourseAccessType.FREE}>
                      Free / Open
                    </SelectItem>
                    <SelectItem value={CourseAccessType.PAID}>Paid</SelectItem>
                    <SelectItem value={CourseAccessType.INVITE_ONLY}>
                      Invite Only
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {accessType === CourseAccessType.PAID ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="course-price">Price</Label>
                    <Input
                      id="course-price"
                      type="number"
                      min={1}
                      step="0.01"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="course-currency">Currency</Label>
                    <CurrencySelect
                      id="course-currency"
                      value={currency}
                      onValueChange={setCurrency}
                    />
                  </div>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={certificateEnabled}
                      onChange={(e) => setCertificateEnabled(e.target.checked)}
                    />
                    Issue completion certificate automatically
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                {accessType === CourseAccessType.PAID ? (
                  <label className="mr-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={certificateEnabled}
                      onChange={(e) => setCertificateEnabled(e.target.checked)}
                    />
                    Cert
                  </label>
                ) : null}
                <Button type="submit" size="sm" disabled={savingCourseSettings}>
                  {savingCourseSettings ? 'Saving...' : 'Save Pricing'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Curriculum Modules & Lessons Outline */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Curriculum ({detail.modules.length}{' '}
                {t('chapter.plural', 'Modules')})
              </CardTitle>
              <CardDescription>
                Click any lesson to edit sections, upload media, or add coding
                challenges.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddModule} className="flex gap-2">
                <Input
                  value={moduleTitle}
                  onChange={(e) => setModuleTitle(e.target.value)}
                  placeholder={`New ${t('chapter.singular', 'module').toLowerCase()} title...`}
                  aria-label="New module title"
                />
                <Button type="submit" variant="secondary">
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </form>

              {detail.modules.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  Add your first module above (e.g. &ldquo;Understanding Pricing Methods&rdquo;) to start authoring interactive lessons.
                </p>
              ) : (
                <div className="space-y-3">
                  {detail.modules.map((mod, idx) => (
                    <div
                      key={mod._id}
                      className="rounded-lg border border-border bg-background p-3.5"
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {idx + 1}. {mod.title}
                          </span>
                          {mod.is_free_preview ? (
                            <Badge variant="secondary" className="text-[10px]">
                              Free Chapter
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-0.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={mod.is_free_preview ? 'secondary' : 'ghost'}
                            className="h-7 px-2 text-[11px]"
                            title={
                              mod.is_free_preview
                                ? 'Chapter is free preview for everyone. Click to require enrollment/payment.'
                                : 'Make entire chapter free preview'
                            }
                            onClick={() =>
                              handleToggleModuleFreePreview(
                                mod._id,
                                Boolean(mod.is_free_preview),
                              )
                            }
                          >
                            {mod.is_free_preview ? (
                              <>
                                <Unlock className="mr-1 h-3 w-3" /> Free
                              </>
                            ) : (
                              <>
                                <Lock className="mr-1 h-3 w-3" /> Paid
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={idx === 0}
                            aria-label="Move module up"
                            onClick={() => handleMoveModule(idx, -1)}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={idx === detail.modules.length - 1}
                            aria-label="Move module down"
                            onClick={() => handleMoveModule(idx, 1)}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setDraft(createEmptyLessonDraft(mod._id))
                            }
                          >
                            <Plus className="h-3.5 w-3.5" /> Lesson
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label="Delete module"
                            onClick={() => handleDeleteModule(mod._id)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>

                      {mod.lessons.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No lessons in this module yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {mod.lessons.map((lesson, lIdx) => {
                            const isSelected = draft._id === lesson._id;
                            return (
                              <div
                                key={lesson._id}
                                className={cn(
                                  'flex items-center justify-between rounded-md border px-2.5 py-2 text-xs transition-colors',
                                  isSelected
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border/60 hover:bg-muted/40',
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectLessonForEdit(mod._id, lesson)
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                >
                                  {renderLessonIcon(lesson.type)}
                                  <span className="truncate font-medium text-foreground">
                                    {lesson.title}
                                  </span>
                                </button>
                                <div className="ml-2 flex shrink-0 items-center gap-0.5">
                                  {lesson.is_preview || mod.is_free_preview ? (
                                    <Badge
                                      variant="outline"
                                      className="mr-1 text-[10px]"
                                    >
                                      Free
                                    </Badge>
                                  ) : null}
                                  <Badge
                                    variant="secondary"
                                    className="mr-1 text-[10px]"
                                  >
                                    {formatLessonTypeLabel(lesson.type)}
                                  </Badge>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={lIdx === 0}
                                    aria-label="Move lesson up"
                                    onClick={() =>
                                      handleMoveLesson(
                                        mod._id,
                                        mod.lessons,
                                        lIdx,
                                        -1,
                                      )
                                    }
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={lIdx === mod.lessons.length - 1}
                                    aria-label="Move lesson down"
                                    onClick={() =>
                                      handleMoveLesson(
                                        mod._id,
                                        mod.lessons,
                                        lIdx,
                                        1,
                                      )
                                    }
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Edit lesson"
                                    onClick={() =>
                                      handleSelectLessonForEdit(mod._id, lesson)
                                    }
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Delete lesson"
                                    onClick={() => handleDeleteLesson(lesson._id)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Modular Rich Lesson Composer */}
        <div className="lg:col-span-7">
          <LessonBlockBuilder
            tenantSlug={tenant.slug}
            modules={detail.modules}
            draft={draft}
            onChange={setDraft}
            onSubmit={handleSaveLesson}
            onResetNew={() =>
              setDraft(
                createEmptyLessonDraft(
                  draft.moduleId || detail.modules[0]?._id || '',
                ),
              )
            }
            saving={savingLesson}
            onError={setError}
            onStatus={(msg) => setStatusMessage(msg)}
          />
        </div>
      </div>
    </div>
  );
}
