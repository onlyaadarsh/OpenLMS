'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileText,
  ImageIcon,
  Settings2,
} from 'lucide-react';
import { CourseAccessType } from '@openlms/types';
import { Button } from '@/components/ui/button';
import { CurrencySelect } from '@/components/ui/currency-select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { CourseCoverField } from '@/components/studio/courses/CourseCoverField';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
} from '@/lib/client/tenant-client';

interface CourseSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  course: Record<string, any>;
  tenantSlug: string;
  defaultCurrency?: string;
  courseLabel: string;
  onSaved: (message: string) => Promise<void> | void;
}

export function CourseSettingsDrawer({
  open,
  onClose,
  course,
  tenantSlug,
  defaultCurrency = 'USD',
  courseLabel,
  onSaved,
}: CourseSettingsDrawerProps) {
  const courseId = String(course._id || '');

  const [activeTab, setActiveTab] = useState('details');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [level, setLevel] = useState('all_levels');
  const [language, setLanguage] = useState('en');
  const [tagsInput, setTagsInput] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [accessType, setAccessType] = useState<CourseAccessType>(
    CourseAccessType.FREE,
  );
  const [price, setPrice] = useState('0');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [certificateEnabled, setCertificateEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drawerMessage, setDrawerMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDrawerMessage(null);
    setTitle(String(course.title || ''));
    setSubtitle(String(course.subtitle || ''));
    setDescription(String(course.description || ''));
    setCategory(String(course.category || 'General'));
    setLevel(String(course.level || 'all_levels'));
    setLanguage(String(course.language || 'en'));
    setTagsInput(Array.isArray(course.tags) ? course.tags.join(', ') : '');
    setThumbnailUrl(String(course.thumbnail_url || ''));
    setAccessType(
      (course.access_type as CourseAccessType) || CourseAccessType.FREE,
    );
    setPrice(String(course.price ?? 0));
    setCurrency(String(course.currency || defaultCurrency || 'USD'));
    setCertificateEnabled(course.certificate_enabled !== false);
  }, [open, course, defaultCurrency]);

  const persistCourse = async (overrideThumbnailUrl?: string) => {
    if (!courseId) return;
    setError(null);
    setDrawerMessage(null);

    const effectiveThumbnail =
      overrideThumbnailUrl !== undefined ? overrideThumbnailUrl : thumbnailUrl;

    let payload: Record<string, unknown>;
    if (overrideThumbnailUrl !== undefined) {
      payload = { thumbnailUrl: effectiveThumbnail.trim() };
    } else {
      if (title.trim().length < 2) {
        setError('Course title must be at least 2 characters.');
        setActiveTab('details');
        return;
      }
      if (description.trim().length < 5) {
        setError(`"About this ${courseLabel}" must be at least 5 characters.`);
        setActiveTab('details');
        return;
      }
      const numericPrice = Number(price);
      if (
        accessType === CourseAccessType.PAID &&
        (!Number.isFinite(numericPrice) || numericPrice <= 0)
      ) {
        setError('Paid courses must have a price greater than 0.');
        setActiveTab('pricing');
        return;
      }
      const tags = tagsInput
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 15);

      payload = {
        title: title.trim(),
        subtitle: subtitle.trim(),
        description: description.trim(),
        category: category.trim() || 'General',
        level: level.trim() || 'all_levels',
        language: language.trim().toLowerCase() || 'en',
        tags,
        thumbnailUrl: effectiveThumbnail.trim(),
        accessType,
        price: accessType === CourseAccessType.PAID ? numericPrice : 0,
        currency: currency.trim().toUpperCase() || 'USD',
        certificateEnabled,
      };
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/v1/courses/${courseId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(extractApiErrorMessage(data, 'Unable to update course settings.'));
        return;
      }

      const msg =
        overrideThumbnailUrl !== undefined
          ? overrideThumbnailUrl
            ? 'Course cover image saved.'
            : 'Course cover image removed.'
          : `${courseLabel} details, cover, and pricing updated.`;

      setDrawerMessage(msg);
      await onSaved(msg);
      if (overrideThumbnailUrl === undefined) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void persistCourse();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-xl"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border px-6 py-4 pr-12 text-left">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-primary" />
            <SheetTitle className="text-base">
              {courseLabel} Details, Cover &amp; Pricing
            </SheetTitle>
          </div>
          <SheetDescription className="text-xs">
            Configure storefront presentation, cover media, and enrollment rules.
          </SheetDescription>
        </SheetHeader>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <div className="shrink-0 border-b border-border bg-muted/20 px-6 py-2.5">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="details" className="gap-1.5 text-xs">
                  <FileText className="h-3.5 w-3.5" />
                  Overview &amp; Info
                </TabsTrigger>
                <TabsTrigger value="cover" className="gap-1.5 text-xs">
                  <ImageIcon className="h-3.5 w-3.5" />
                  Cover Photo
                </TabsTrigger>
                <TabsTrigger value="pricing" className="gap-1.5 text-xs">
                  <CreditCard className="h-3.5 w-3.5" />
                  Pricing &amp; Access
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              <TabsContent value="details" className="mt-0 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-course-title">Title</Label>
                  <Input
                    id="drawer-course-title"
                    required
                    minLength={2}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-course-subtitle">Subtitle</Label>
                  <Input
                    id="drawer-course-subtitle"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="A concise one-line promise for learners"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-course-description">
                    About this {courseLabel}
                  </Label>
                  <Textarea
                    id="drawer-course-description"
                    required
                    minLength={5}
                    rows={5}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={`Shown under "About this ${courseLabel}" on your public catalog page.`}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="drawer-course-category">Category</Label>
                    <Input
                      id="drawer-course-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="drawer-course-level">Level</Label>
                    <Select value={level} onValueChange={setLevel}>
                      <SelectTrigger id="drawer-course-level">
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
                    <Label htmlFor="drawer-course-language">Language</Label>
                    <Input
                      id="drawer-course-language"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      placeholder="en"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="drawer-course-tags">
                    Tags (comma-separated)
                  </Label>
                  <Input
                    id="drawer-course-tags"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="Node.js, Backend Development, System Architecture"
                  />
                </div>
              </TabsContent>

              <TabsContent value="cover" className="mt-0 space-y-4">
                <div className="rounded-xl border border-border bg-muted/20 p-4">
                  <CourseCoverField
                    tenantSlug={tenantSlug}
                    value={thumbnailUrl}
                    onChange={setThumbnailUrl}
                    onUploadedOrCleared={(nextUrl) => persistCourse(nextUrl)}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Uploading or removing a cover photo saves immediately so your
                  storefront catalog cards reflect the update right away.
                </p>
              </TabsContent>

              <TabsContent value="pricing" className="mt-0 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="drawer-course-access">Access Mode</Label>
                  <Select
                    value={accessType}
                    onValueChange={(value) =>
                      setAccessType(value as CourseAccessType)
                    }
                  >
                    <SelectTrigger id="drawer-course-access">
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
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="drawer-course-price">Price</Label>
                      <Input
                        id="drawer-course-price"
                        type="number"
                        min={1}
                        step="0.01"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="drawer-course-currency">Currency</Label>
                      <CurrencySelect
                        id="drawer-course-currency"
                        value={currency}
                        onValueChange={setCurrency}
                      />
                    </div>
                  </div>
                ) : null}

                <label className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4 text-sm text-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={certificateEnabled}
                    onChange={(e) => setCertificateEnabled(e.target.checked)}
                  />
                  <span>
                    <span className="block font-medium">
                      Issue completion certificate automatically
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Learners receive a verifiable certificate once all
                      mandatory lessons are completed.
                    </span>
                  </span>
                </label>

                <p className="text-xs text-muted-foreground">
                  Tip: Even on Paid courses, you can mark individual chapters or
                  lessons as Free Preview inside the Curriculum outline.
                </p>
              </TabsContent>
            </div>
          </Tabs>

          <SheetFooter className="shrink-0 flex-col gap-3 border-t border-border bg-background px-6 py-4 sm:flex-col sm:space-x-0">
            {error ? (
              <div
                className="w-full rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                role="alert"
              >
                {error}
              </div>
            ) : null}
            {drawerMessage && !error ? (
              <div className="flex w-full items-center gap-2 rounded-lg border border-border bg-primary/10 px-3 py-2 text-xs text-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                {drawerMessage}
              </div>
            ) : null}

            <div className="flex w-full items-center justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
