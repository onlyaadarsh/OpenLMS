'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { GeneratedCourseOutline } from '@openlms/types';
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
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';
import { formatLessonTypeLabel } from '@/lib/lesson-format';

export function AiOutlineCopilotPanel({
  onComplete,
}: {
  onComplete: () => Promise<void>;
}) {
  const { tenant, basePath } = useTenantContext();

  const [topic, setTopic] = useState('');
  const [domain, setDomain] = useState('Executive & Professional');
  const [audience, setAudience] = useState('Team leads & practitioners');
  const [level, setLevel] = useState('intermediate');
  const [moduleCount, setModuleCount] = useState(4);
  const [lessonsPerModule, setLessonsPerModule] = useState(3);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outline, setOutline] = useState<GeneratedCourseOutline | null>(null);
  const [savedCourseId, setSavedCourseId] = useState<string | null>(null);

  const runGenerator = async (saveAsDraft: boolean) => {
    setError(null);
    setGenerating(true);
    setSavedCourseId(null);

    try {
      const res = await fetch('/api/v1/ai/copilot/course-outline', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          topic,
          domain,
          audience,
          level,
          moduleCount: Number(moduleCount) || 4,
          lessonsPerModule: Number(lessonsPerModule) || 3,
          saveAsDraft,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to generate course outline.');
        return;
      }
      setOutline(data.outline);
      if (data.savedCourseId) {
        setSavedCourseId(data.savedCourseId);
      }
      await onComplete();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-primary" />
            AI Course &amp; Curriculum Builder
          </CardTitle>
          <CardDescription>
            Generate domain-agnostic structured modules and lessons for any
            subject, or save directly as an editable draft course in Studio.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Course Topic *</Label>
              <Input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Hospitality Leadership for Boutique Hotel Managers"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Domain / Discipline</Label>
              <Input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Target Audience</Label>
              <Input
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Modules</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={moduleCount}
                onChange={(e) => setModuleCount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Lessons per Module</Label>
              <Input
                type="number"
                min={1}
                max={8}
                value={lessonsPerModule}
                onChange={(e) => setLessonsPerModule(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Difficulty Level</Label>
              <Select value={level} onValueChange={setLevel}>
                <SelectTrigger>
                  <SelectValue placeholder="Select difficulty" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="beginner">Beginner</SelectItem>
                  <SelectItem value="intermediate">Intermediate</SelectItem>
                  <SelectItem value="advanced">Advanced</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {error ? (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={generating || topic.trim().length < 3}
              onClick={() => runGenerator(false)}
            >
              {generating ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="mr-1.5 h-4 w-4" />
              )}
              Preview Outline
            </Button>
            <Button
              type="button"
              disabled={generating || topic.trim().length < 3}
              onClick={() => runGenerator(true)}
            >
              <BookOpen className="mr-1.5 h-4 w-4" />
              Generate &amp; Create Draft Course
            </Button>
          </div>
        </CardContent>
      </Card>

      {savedCourseId ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-700">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4" />
            Draft course, modules, and lessons created in Studio!
          </span>
          <Button asChild size="sm">
            <Link
              href={withBasePath(basePath, `/studio/courses/${savedCourseId}`)}
            >
              Open Course Builder
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : null}

      {outline ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{outline.category}</Badge>
              {outline.tags.slice(0, 4).map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
            <CardTitle className="mt-2 text-lg">{outline.title}</CardTitle>
            <CardDescription>{outline.subtitle || outline.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {outline.modules.map((mod, idx) => (
              <div
                key={`${mod.title}-${idx}`}
                className="rounded-lg border border-border p-4 space-y-2"
              >
                <p className="font-semibold text-sm text-foreground">
                  {idx + 1}. {mod.title}
                </p>
                {mod.description ? (
                  <p className="text-xs text-muted-foreground">
                    {mod.description}
                  </p>
                ) : null}
                <ul className="space-y-1.5 pt-1 text-xs">
                  {mod.lessons.map((lesson, lIdx) => (
                    <li
                      key={`${lesson.title}-${lIdx}`}
                      className="flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5"
                    >
                      <span>
                        {idx + 1}.{lIdx + 1} {lesson.title}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {formatLessonTypeLabel(lesson.type)} · {lesson.durationMinutes}m
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
