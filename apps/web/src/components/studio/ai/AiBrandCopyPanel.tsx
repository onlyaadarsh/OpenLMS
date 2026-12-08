'use client';

import React, { useState } from 'react';
import { CheckCircle2, Palette, Sparkles } from 'lucide-react';
import type { SuggestedThemeCopy } from '@openlms/types';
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
import { useTenantContext } from '@/components/tenant/TenantContext';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';

export function AiBrandCopyPanel({
  onComplete,
}: {
  onComplete: () => Promise<void>;
}) {
  const { tenant } = useTenantContext();

  const [industry, setIndustry] = useState('');
  const [tone, setTone] = useState('Executive, clear, and trustworthy');
  const [academyDescription, setAcademyDescription] = useState('');
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<SuggestedThemeCopy | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAppliedNotice(null);
    setGenerating(true);

    try {
      const res = await fetch('/api/v1/ai/copilot/theme-copy', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenant.slug),
        },
        body: JSON.stringify({
          industry,
          tone,
          academyDescription,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || 'Unable to generate brand suggestions.');
        return;
      }
      setSuggestion(data.suggestion);
      await onComplete();
    } finally {
      setGenerating(false);
    }
  };

  const handleApplyToDraft = async () => {
    if (!suggestion) return;
    setApplying(true);
    setError(null);

    try {
      const headers = buildTenantClientHeaders(tenant.slug);
      const draftRes = await fetch('/api/v1/themes/draft', {
        credentials: 'include',
        headers,
        cache: 'no-store',
      });
      const draftData = await draftRes.json().catch(() => null);
      if (!draftRes.ok || !draftData?.theme) {
        setError('Unable to load draft theme.');
        return;
      }

      const currentTheme = draftData.theme;
      const updatedHome = Array.isArray(currentTheme.pages?.home)
        ? currentTheme.pages.home.map((block: any) =>
            block.type === 'hero'
              ? {
                  ...block,
                  headline: suggestion.heroHeadline,
                  subheadline: suggestion.heroSubheadline,
                }
              : block,
          )
        : [];

      const saveRes = await fetch('/api/v1/themes/draft', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          ...currentTheme,
          branding: {
            ...currentTheme.branding,
            tagline: suggestion.brandTagline,
          },
          colors: {
            ...currentTheme.colors,
            light: {
              ...currentTheme.colors.light,
              primary: suggestion.primaryHex,
              accent: suggestion.accentHex,
            },
          },
          pages: {
            ...currentTheme.pages,
            home: updatedHome,
          },
          copy: {
            ...currentTheme.copy,
            en: {
              ...(currentTheme.copy?.en || {}),
              ...suggestion.copyOverrides,
            },
          },
        }),
      });

      if (!saveRes.ok) {
        setError('Unable to save suggested updates to theme draft.');
        return;
      }

      await onComplete();
      setAppliedNotice(
        'Applied colors, hero copy, and terminology to your Draft Theme. Preview the changes and click Publish Live.',
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="h-4 w-4 text-primary" />
            Theme &amp; Terminology Copy Assistant
          </CardTitle>
          <CardDescription>
            Describe your academy niche to generate domain-appropriate UI
            terminology, hero copy, and palette accents.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Industry / Niche *</Label>
                <Input
                  required
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g. Culinary Arts, Healthcare Compliance, Finance"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Brand Voice &amp; Tone</Label>
                <Input value={tone} onChange={(e) => setTone(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Academy Description *</Label>
              <Textarea
                required
                rows={3}
                value={academyDescription}
                onChange={(e) => setAcademyDescription(e.target.value)}
                placeholder="Briefly describe who you teach and the outcomes learners gain..."
              />
            </div>

            {error ? (
              <p className="text-xs text-destructive" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={generating}>
              <Sparkles className="mr-1.5 h-4 w-4" />
              {generating ? 'Generating...' : 'Suggest Brand & Copy'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {suggestion ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                {suggestion.heroHeadline}
              </CardTitle>
              <CardDescription>{suggestion.brandTagline}</CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={applying}
              onClick={handleApplyToDraft}
            >
              {applying ? 'Applying...' : 'Apply to Draft Theme'}
            </Button>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="text-muted-foreground">{suggestion.heroSubheadline}</p>

            <div className="flex flex-wrap gap-4">
              <div className="flex items-center gap-2">
                <span
                  className="h-6 w-6 rounded border border-border"
                  style={{ backgroundColor: suggestion.primaryHex }}
                />
                <span className="font-mono text-xs">
                  Primary: {suggestion.primaryHex}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="h-6 w-6 rounded border border-border"
                  style={{ backgroundColor: suggestion.accentHex }}
                />
                <span className="font-mono text-xs">
                  Accent: {suggestion.accentHex}
                </span>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(suggestion.copyOverrides).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded border border-border px-3 py-1.5 text-xs"
                >
                  <span className="font-mono text-muted-foreground">{key}</span>
                  <span className="font-medium text-foreground">{value}</span>
                </div>
              ))}
            </div>

            {appliedNotice ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                {appliedNotice}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
