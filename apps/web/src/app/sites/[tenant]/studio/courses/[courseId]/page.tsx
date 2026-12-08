'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { LessonType } from '@openlms/types';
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
import { Textarea } from '@/components/ui/textarea';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';
import type { PublicCourseDetail } from '@/lib/server/tenant-api';

export default function StudioCourseEditorPage() {
  const params = useParams<{ courseId: string }>();
  const courseId = params?.courseId;
  const { tenant, basePath } = useTenantContext();
  const { t } = useTenantCopy();

  const [detail, setDetail] = useState<PublicCourseDetail | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [moduleTitle, setModuleTitle] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonType, setLessonType] = useState<LessonType>(LessonType.ARTICLE);
  const [lessonBody, setLessonBody] = useState('');
  const [assetKey, setAssetKey] = useState('');
  const [isPreview, setIsPreview] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [ragChunkCount, setRagChunkCount] = useState<number | null>(null);
  const [indexingRag, setIndexingRag] = useState(false);

  const handleAiQuizSummary = async () => {
    setError(null);
    setAiGenerating(true);
    try {
      const res = await fetch('/api/v1/ai/copilot/quiz-summary', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          lessonTitle: lessonTitle || 'Lesson Notes',
          lessonContent: lessonBody,
          questionCount: 3,
          difficulty: 'intermediate',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) {
        setError(data.message || 'Unable to generate AI summary & quiz.');
        return;
      }
      const { summary, keyTakeaways, questions } = data.result;
      const formatted = [
        lessonBody.trim(),
        '',
        '## Lesson Summary',
        summary,
        '',
        '### Key Takeaways',
        ...keyTakeaways.map((item: string) => `- ${item}`),
        '',
        '### Self-Check Quiz',
        ...questions.map(
          (q: any, idx: number) =>
            `${idx + 1}. **${q.question}**\n${q.options.map((opt: string, oIdx: number) => `   - ${opt}${oIdx === q.correctIndex ? ' *(Correct)*' : ''}`).join('\n')}\n   > ${q.explanation}`,
        ),
      ]
        .filter(Boolean)
        .join('\n');
      setLessonBody(formatted);
      setStatusMessage('Appended AI summary and quiz questions to lesson body.');
    } finally {
      setAiGenerating(false);
    }
  };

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
    setSelectedModuleId((prev) => prev || data.modules[0]?._id || '');
  }, [courseId, tenant.slug]);

  useEffect(() => {
    loadCourse();
    loadRagStatus();
  }, [loadCourse, loadRagStatus]);

  const tenantHeaders = buildTenantClientHeaders(tenant.slug);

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
    setSelectedModuleId(data._id);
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

  const handleUploadAsset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/v1/storage/upload?folder=lessons', {
      method: 'POST',
      credentials: 'include',
      headers: tenantHeaders,
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message || 'Upload failed.');
      return;
    }
    setAssetKey(data.key);
    setStatusMessage(`Attached file: ${data.key}`);
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId || !selectedModuleId) {
      setError('Select or create a module first.');
      return;
    }
    setError(null);

    const content =
      lessonType === LessonType.ARTICLE
        ? { type: LessonType.ARTICLE, markdown: lessonBody }
        : lessonType === LessonType.VIDEO
          ? {
              type: LessonType.VIDEO,
              assetKey: assetKey || undefined,
              externalUrl: !assetKey ? lessonBody || undefined : undefined,
            }
          : {
              type: LessonType.DOCUMENT,
              assetKey: assetKey || lessonBody,
              fileName: lessonTitle,
            };

    const res = await fetch(
      `/api/v1/courses/${courseId}/modules/${selectedModuleId}/lessons`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...tenantHeaders },
        body: JSON.stringify({
          title: lessonTitle,
          isPreview,
          isMandatory: true,
          content,
        }),
      },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message || 'Unable to add lesson.');
      return;
    }

    setLessonTitle('');
    setLessonBody('');
    setAssetKey('');
    setStatusMessage(`Added lesson "${data.title}".`);
    await Promise.all([loadCourse(), loadRagStatus()]);
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!courseId) return;
    await fetch(`/api/v1/courses/${courseId}/lessons/${lessonId}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: tenantHeaders,
    });
    await Promise.all([loadCourse(), loadRagStatus()]);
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
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Loading curriculum editor...
      </div>
    );
  }

  const course = detail.course as Record<string, any>;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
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
            {course.category} · {course.total_lessons} lessons
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Curriculum ({detail.modules.length}{' '}
                {t('chapter.plural', 'Modules')})
              </CardTitle>
              <CardDescription>
                Organize modules and multi-format lessons for your learners.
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
                  <Plus className="h-4 w-4" /> Add Module
                </Button>
              </form>

              {detail.modules.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  Add your first module above to start adding lessons.
                </p>
              ) : (
                <div className="space-y-3">
                  {detail.modules.map((mod, idx) => (
                    <div
                      key={mod._id}
                      className="rounded-lg border border-border bg-background p-4"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {idx + 1}. {mod.title}
                        </span>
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

                      {mod.lessons.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No lessons in this module yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {mod.lessons.map((lesson) => (
                            <div
                              key={lesson._id}
                              className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2 text-sm"
                            >
                              <div className="flex items-center gap-2">
                                {lesson.type === 'video' ? (
                                  <PlayCircle className="h-4 w-4 text-primary" />
                                ) : (
                                  <FileText className="h-4 w-4 text-muted-foreground" />
                                )}
                                <span>{lesson.title}</span>
                                {lesson.is_preview ? (
                                  <Badge variant="outline">Preview</Badge>
                                ) : null}
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary" className="uppercase">
                                  {lesson.type}
                                </Badge>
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
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="sticky top-6">
            <CardHeader>
              <CardTitle className="text-base">
                Add {t('lesson.singular', 'Lesson')}
              </CardTitle>
              <CardDescription>
                Supports rich text, uploaded videos, or downloadable PDFs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddLesson} className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="moduleSelect">Target Module</Label>
                  <select
                    id="moduleSelect"
                    value={selectedModuleId}
                    onChange={(e) => setSelectedModuleId(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Select module...</option>
                    {detail.modules.map((m) => (
                      <option key={m._id} value={m._id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="lessonFormat">Format</Label>
                  <select
                    id="lessonFormat"
                    value={lessonType}
                    onChange={(e) =>
                      setLessonType(e.target.value as LessonType)
                    }
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value={LessonType.ARTICLE}>Article / Reading</option>
                    <option value={LessonType.VIDEO}>Video Lesson</option>
                    <option value={LessonType.DOCUMENT}>
                      Workbook / PDF Document
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="lessonTitle">Lesson Title</Label>
                  <Input
                    id="lessonTitle"
                    required
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder="e.g. Case Study: Team Alignment"
                  />
                </div>

                {lessonType !== LessonType.ARTICLE ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="assetUpload">Upload Media / PDF</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="assetUpload"
                        type="file"
                        onChange={handleUploadAsset}
                        className="cursor-pointer"
                      />
                      <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </div>
                    {assetKey ? (
                      <p className="font-mono text-xs text-primary">
                        Uploaded: {assetKey}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="lessonBody">
                    {lessonType === LessonType.ARTICLE
                      ? 'Article Markdown'
                      : 'Or External URL'}
                  </Label>
                  <Textarea
                    id="lessonBody"
                    value={lessonBody}
                    onChange={(e) => setLessonBody(e.target.value)}
                    placeholder={
                      lessonType === LessonType.ARTICLE
                        ? '# Lesson Notes...'
                        : 'https://...'
                    }
                  />
                  {lessonType === LessonType.ARTICLE ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={aiGenerating || lessonBody.trim().length < 20}
                      onClick={handleAiQuizSummary}
                    >
                      <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
                      {aiGenerating
                        ? 'Generating...'
                        : 'AI: Append Summary & Quiz'}
                    </Button>
                  ) : null}
                </div>

                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={isPreview}
                    onChange={(e) => setIsPreview(e.target.checked)}
                  />
                  Enable free preview before enrollment
                </label>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={!selectedModuleId}
                >
                  <Plus className="h-4 w-4" /> Add Lesson
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
