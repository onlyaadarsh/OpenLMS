'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Plus } from 'lucide-react';
import { CourseAccessType } from '@openlms/types';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Textarea } from '@/components/ui/textarea';
import { CourseCoverField } from '@/components/studio/courses/CourseCoverField';
import { useTenantContext, useTenantCopy } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  withBasePath,
} from '@/lib/client/tenant-client';
import { useTenantUsage } from '@/lib/client/tenant-usage';

const SUGGESTED_CATEGORIES = [
  'Management & Leadership',
  'Finance & Operations',
  'Compliance & HR',
  'Design & Creative',
  'Sales & Communication',
  'Software & Engineering',
];

export default function StudioCreateCoursePage() {
  const router = useRouter();
  const { tenant, basePath } = useTenantContext();
  const { t } = useTenantCopy();
  const { courseLimitReached } = useTenantUsage(tenant.slug);

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState('Management & Leadership');
  const [level, setLevel] = useState('all_levels');
  const [language, setLanguage] = useState('en');
  const [tagsInput, setTagsInput] = useState('');
  const [accessType, setAccessType] = useState<CourseAccessType>(
    CourseAccessType.FREE,
  );
  const [price, setPrice] = useState('0');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numericPrice = Number(price);
    if (
      accessType === CourseAccessType.PAID &&
      (!Number.isFinite(numericPrice) || numericPrice <= 0)
    ) {
      setError('Paid courses must have a price greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 15);
      const res = await fetch('/api/v1/courses', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          title,
          subtitle: subtitle || undefined,
          category,
          level,
          language: language.trim().toLowerCase() || 'en',
          tags,
          description,
          accessType,
          price: accessType === CourseAccessType.PAID ? numericPrice : 0,
          currency: tenant.settings.defaultCurrency || 'USD',
          thumbnailUrl: thumbnailUrl.trim() || undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to create course.');
        return;
      }

      router.push(withBasePath(basePath, `/studio/courses/${data._id}`));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href={withBasePath(basePath, '/studio/courses')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to{' '}
          {t('course.plural', 'Courses')}
        </Link>
        <h1 className="mt-2 font-heading text-2xl font-bold text-foreground">
          Create New {t('course.singular', 'Course')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set up the core details first, then build modules and lessons.
        </p>
      </div>

      <Card>
        <form onSubmit={handleCreate}>
          <CardHeader>
            <CardTitle className="text-base">Basic Information</CardTitle>
            <CardDescription>
              OpenLMS supports any subject — business, coaching, compliance,
              design, or technical training.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Executive Communication & Stakeholder Alignment"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="subtitle">Subtitle (optional)</Label>
              <Input
                id="subtitle"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="A concise one-line promise for learners"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="category">Category / Discipline</Label>
                <Input
                  id="category"
                  list="category-suggestions"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
                <datalist id="category-suggestions">
                  {SUGGESTED_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="accessType">Access &amp; Pricing</Label>
                <Select
                  value={accessType}
                  onValueChange={(value) =>
                    setAccessType(value as CourseAccessType)
                  }
                >
                  <SelectTrigger id="accessType">
                    <SelectValue placeholder="Choose access type" />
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
            </div>

            {accessType === CourseAccessType.PAID ? (
              <div className="space-y-1.5">
                <Label htmlFor="price">
                  Price ({tenant.settings.defaultCurrency})
                </Label>
                <Input
                  id="price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="level">Level</Label>
                <Select value={level} onValueChange={setLevel}>
                  <SelectTrigger id="level">
                    <SelectValue placeholder="Choose level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all_levels">All Levels</SelectItem>
                    <SelectItem value="beginner">Beginner</SelectItem>
                    <SelectItem value="intermediate">Intermediate</SelectItem>
                    <SelectItem value="advanced">Advanced</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="language">Language</Label>
                <Input
                  id="language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  placeholder="en"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tags">Tags (comma-separated)</Label>
                <Input
                  id="tags"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Node.js, Backend, API"
                />
              </div>
            </div>

            <CourseCoverField
              tenantSlug={tenant.slug}
              value={thumbnailUrl}
              onChange={setThumbnailUrl}
            />

            <div className="space-y-1.5">
              <Label htmlFor="description">
                About this {t('course.singular', 'Course')} (Overview)
              </Label>
              <Textarea
                id="description"
                required
                minLength={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What will participants achieve by completing this program?"
                className="min-h-[140px]"
              />
            </div>

            {error ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </CardContent>

          <CardFooter className="justify-end gap-2">
            <Button asChild variant="outline">
              <Link href={withBasePath(basePath, '/studio/courses')}>
                Cancel
              </Link>
            </Button>
            <Button
              type="submit"
              disabled={saving || courseLimitReached}
              title={
                courseLimitReached
                  ? 'Course limit reached on your current plan.'
                  : undefined
              }
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Creating...' : 'Create & Build Curriculum'}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
