'use client';

import React from 'react';
import type { ThemeConfig } from '@openlms/types';
import { DEFAULT_COPY_STRINGS } from '@openlms/theme';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const COPY_LABELS: Record<string, string> = {
  'course.singular': 'Course (Singular)',
  'course.plural': 'Courses (Plural)',
  'chapter.singular': 'Module (Singular)',
  'chapter.plural': 'Modules (Plural)',
  'lesson.singular': 'Lesson (Singular)',
  'lesson.plural': 'Lessons (Plural)',
  'instructor.singular': 'Instructor (Singular)',
  'learner.singular': 'Learner (Singular)',
  'learner.plural': 'Learners (Plural)',
  'cta.enroll': 'Enroll Button Label',
  'cta.continue': 'Continue Button Label',
  'cta.preview': 'Free Preview Badge',
  'catalog.empty': 'Empty Catalog Message',
  'certificate.title': 'Certificate Title',
  'checkout.submit': 'Checkout Button Label',
};

export function CopyDictionaryEditor({
  theme,
  onChange,
}: {
  theme: ThemeConfig;
  onChange: (nextTheme: ThemeConfig) => void;
}) {
  const overrides = theme.copy?.en ?? {};

  const updateKey = (key: string, value: string) => {
    const nextLocale = { ...overrides };
    if (!value.trim() || value === DEFAULT_COPY_STRINGS[key]) {
      delete nextLocale[key];
    } else {
      nextLocale[key] = value;
    }

    onChange({
      ...theme,
      copy: {
        ...theme.copy,
        en: nextLocale,
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Terminology &amp; Copy Overrides
          </h3>
          <p className="text-xs text-muted-foreground">
            Adapt platform terminology for your domain (e.g. &ldquo;Program&rdquo;,
            &ldquo;Workshop&rdquo;, &ldquo;Cohort&rdquo;, or &ldquo;Training Track&rdquo;).
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onChange({ ...theme, copy: { ...theme.copy, en: {} } })}
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset All
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(DEFAULT_COPY_STRINGS).map(([key, defaultValue]) => (
          <div key={key} className="space-y-1">
            <Label htmlFor={`copy-${key}`} className="text-xs">
              {COPY_LABELS[key] || key}
            </Label>
            <Input
              id={`copy-${key}`}
              value={overrides[key] ?? ''}
              placeholder={defaultValue}
              onChange={(e) => updateKey(key, e.target.value)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
