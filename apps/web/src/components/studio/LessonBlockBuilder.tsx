'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  Film,
  Heading,
  HelpCircle,
  Image as ImageIcon,
  Info,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CodingLanguage,
  type LessonContent,
  type LessonContentBlock,
  LessonType,
  type VideoAssetSummary,
} from '@openlms/types';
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
import { Textarea } from '@/components/ui/textarea';
import { VideoLibraryPickerDialog } from '@/components/studio/videos/VideoLibraryPickerDialog';
import { buildTenantClientHeaders } from '@/lib/client/tenant-client';
import { uploadVideoMultipart } from '@/lib/client/video-upload';

function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export interface EditableLessonDraft {
  _id?: string;
  moduleId: string;
  title: string;
  type: LessonType;
  subtitle: string;
  summary: string;
  durationMinutes: number;
  isPreview: boolean;
  bannerImageKey: string;
  bannerImageUrl: string;
  bannerPreviewUrl?: string;
  primaryVideoAssetId: string;
  primaryAssetKey: string;
  primaryExternalUrl: string;
  primaryFileName: string;
  blocks: LessonContentBlock[];
}

export function createEmptyLessonDraft(moduleId: string): EditableLessonDraft {
  return {
    moduleId,
    title: '',
    type: LessonType.RICH,
    subtitle: '',
    summary: '',
    durationMinutes: 5,
    isPreview: false,
    bannerImageKey: '',
    bannerImageUrl: '',
    primaryVideoAssetId: '',
    primaryAssetKey: '',
    primaryExternalUrl: '',
    primaryFileName: '',
    blocks: [
      {
        id: makeId('txt'),
        kind: 'text',
        title: 'Key Concept',
        markdown: '',
      },
    ],
  };
}

export function hydrateDraftFromLesson(
  moduleId: string,
  lesson: Record<string, any>,
): EditableLessonDraft {
  const c = (lesson.content || {}) as Record<string, any>;
  const existingBlocks = Array.isArray(c.blocks)
    ? (c.blocks as LessonContentBlock[])
    : [];

  const blocks: LessonContentBlock[] =
    existingBlocks.length > 0
      ? existingBlocks
      : c.type === LessonType.CODING
        ? [
            {
              id: makeId('code'),
              kind: 'coding',
              title: lesson.title || 'Coding Challenge',
              language: (c.language as CodingLanguage) || CodingLanguage.JAVASCRIPT,
              promptMarkdown: c.promptMarkdown || '',
              functionName: c.functionName || 'solve',
              starterCode: c.starterCode || 'function solve() {\n  return null;\n}',
              solutionHint: c.solutionHint || '',
              testCases: Array.isArray(c.testCases) && c.testCases.length > 0
                ? c.testCases
                : [
                    {
                      id: makeId('tc'),
                      name: 'Sample Case 1',
                      inputJson: '[2, 3]',
                      expectedJson: '5',
                      isHidden: false,
                    },
                  ],
            },
          ]
        : c.markdown
          ? [
              {
                id: makeId('txt'),
                kind: 'text',
                title: lesson.title,
                markdown: String(c.markdown),
              },
            ]
          : [];

  return {
    _id: String(lesson._id),
    moduleId,
    title: String(lesson.title || ''),
    type: (lesson.type as LessonType) || LessonType.RICH,
    subtitle: String(c.subtitle || ''),
    summary: String(c.summary || ''),
    durationMinutes: Math.max(
      1,
      Math.round(Number(lesson.duration_seconds || 300) / 60),
    ),
    isPreview: Boolean(lesson.is_preview),
    bannerImageKey: String(c.bannerImageKey || ''),
    bannerImageUrl: String(c.bannerImageUrl || ''),
    bannerPreviewUrl: c.bannerSignedUrl || c.bannerImageUrl || undefined,
    primaryVideoAssetId: String(c.videoAssetId || ''),
    primaryAssetKey: String(c.assetKey || ''),
    primaryExternalUrl: String(c.externalUrl || ''),
    primaryFileName: String(c.fileName || ''),
    blocks,
  };
}

export function buildLessonContentPayload(
  draft: EditableLessonDraft,
): LessonContent {
  if (draft.type === LessonType.CODING) {
    const codeBlock = draft.blocks.find((b) => b.kind === 'coding') as
      | Extract<LessonContentBlock, { kind: 'coding' }>
      | undefined;

    return {
      type: LessonType.CODING,
      subtitle: draft.subtitle.trim() || undefined,
      bannerImageKey: draft.bannerImageKey.trim() || undefined,
      bannerImageUrl: draft.bannerImageUrl.trim() || undefined,
      language: codeBlock?.language || CodingLanguage.JAVASCRIPT,
      promptMarkdown:
        codeBlock?.promptMarkdown?.trim() ||
        draft.summary.trim() ||
        `Solve "${draft.title}" cleanly.`,
      functionName: codeBlock?.functionName?.trim() || 'solve',
      starterCode:
        codeBlock?.starterCode || 'function solve() {\n  return null;\n}',
      solutionHint: codeBlock?.solutionHint?.trim() || undefined,
      testCases:
        codeBlock?.testCases && codeBlock.testCases.length > 0
          ? codeBlock.testCases
          : [
              {
                id: makeId('tc'),
                name: 'Sample Case',
                inputJson: '[1]',
                expectedJson: '1',
                isHidden: false,
              },
            ],
      blocks: draft.blocks,
    };
  }

  if (draft.type === LessonType.VIDEO) {
    return {
      type: LessonType.VIDEO,
      subtitle: draft.subtitle.trim() || undefined,
      bannerImageKey: draft.bannerImageKey.trim() || undefined,
      bannerImageUrl: draft.bannerImageUrl.trim() || undefined,
      videoAssetId: draft.primaryVideoAssetId.trim() || undefined,
      assetKey: draft.primaryAssetKey.trim() || undefined,
      externalUrl: draft.primaryExternalUrl.trim() || undefined,
      transcript: draft.summary.trim() || undefined,
      blocks: draft.blocks,
    };
  }

  if (draft.type === LessonType.DOCUMENT) {
    return {
      type: LessonType.DOCUMENT,
      subtitle: draft.subtitle.trim() || undefined,
      assetKey: draft.primaryAssetKey.trim() || draft.primaryExternalUrl.trim() || 'document',
      fileName: draft.primaryFileName.trim() || draft.title.trim(),
    };
  }

  if (draft.type === LessonType.ARTICLE) {
    const combinedText = draft.blocks
      .filter((b): b is Extract<LessonContentBlock, { kind: 'text' }> => b.kind === 'text')
      .map((b) => b.markdown)
      .join('\n\n');

    return {
      type: LessonType.ARTICLE,
      subtitle: draft.subtitle.trim() || undefined,
      bannerImageKey: draft.bannerImageKey.trim() || undefined,
      bannerImageUrl: draft.bannerImageUrl.trim() || undefined,
      markdown: combinedText || draft.summary.trim(),
      blocks: draft.blocks,
    };
  }

  return {
    type: LessonType.RICH,
    subtitle: draft.subtitle.trim() || undefined,
    summary: draft.summary.trim() || undefined,
    bannerImageKey: draft.bannerImageKey.trim() || undefined,
    bannerImageUrl: draft.bannerImageUrl.trim() || undefined,
    blocks: draft.blocks,
  };
}

interface LessonBlockBuilderProps {
  tenantSlug: string;
  modules: Array<{ _id: string; title: string }>;
  draft: EditableLessonDraft;
  onChange: (next: EditableLessonDraft) => void;
  onSubmit: (e: React.FormEvent) => void;
  onResetNew?: () => void;
  saving?: boolean;
  onError?: (msg: string | null) => void;
  onStatus?: (msg: string) => void;
}

export function LessonBlockBuilder({
  tenantSlug,
  modules,
  draft,
  onChange,
  onSubmit,
  onResetNew,
  saving = false,
  onError,
  onStatus,
}: LessonBlockBuilderProps) {
  const [aiLoading, setAiLoading] = useState(false);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [videoUploadPct, setVideoUploadPct] = useState<number | null>(null);
  const [videoPickerTarget, setVideoPickerTarget] = useState<'primary' | string | null>(null);
  const [showBannerConfig, setShowBannerConfig] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(draft.blocks[0] ? [draft.blocks[0].id] : []),
  );

  useEffect(() => {
    setExpandedIds(
      new Set(draft.blocks.length <= 2 ? draft.blocks.map((b) => b.id) : draft.blocks[0] ? [draft.blocks[0].id] : []),
    );
    // Reset only when switching to a different lesson / new lesson draft
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft._id]);

  const toggleBlockExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getBlockSummary = (block: LessonContentBlock): string => {
    if (block.kind === 'heading') return block.title || 'Section heading';
    if (block.kind === 'text')
      return block.title || block.markdown.slice(0, 60) || 'Markdown text section';
    if (block.kind === 'callout')
      return block.title || block.body.slice(0, 60) || 'Callout box';
    if (block.kind === 'image')
      return block.title || block.caption || (block.assetKey ? 'Uploaded image' : 'Image block');
    if (block.kind === 'video')
      return (
        block.title ||
        (block.videoAssetId
          ? 'HLS Video Library Asset'
          : block.assetKey
            ? 'Uploaded video'
            : block.externalUrl || 'Video block')
      );
    if (block.kind === 'document')
      return block.title || block.fileName || 'Document attachment';
    if (block.kind === 'quiz')
      return `${block.title} (${block.questions.length} question${block.questions.length === 1 ? '' : 's'})`;
    if (block.kind === 'coding')
      return `${block.title} (${block.language.toUpperCase()} · ${block.testCases.length} tests)`;
    return '';
  };

  const uploadToStorage = async (
    file: File,
    targetKey: string,
  ): Promise<{ key: string; url: string } | null> => {
    onError?.(null);
    setUploadingFor(targetKey);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/v1/storage/upload?folder=lessons', {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError?.(data.message || 'File upload failed.');
        return null;
      }
      onStatus?.(`Uploaded file "${file.name}".`);
      return { key: data.key, url: data.url };
    } finally {
      setUploadingFor(null);
    }
  };

  const uploadHlsVideo = async (
    file: File,
    targetKey: string,
  ): Promise<VideoAssetSummary | null> => {
    onError?.(null);
    setUploadingFor(targetKey);
    setVideoUploadPct(0);
    try {
      const created = await uploadVideoMultipart({
        file,
        title: draft.title.trim() || undefined,
        tenantSlug,
        onProgress: (p) => setVideoUploadPct(p.percent),
      });
      onStatus?.(
        `Uploaded "${created.title}". Background HLS transcoding queued automatically.`,
      );
      return created;
    } catch (err) {
      onError?.(
        err instanceof Error ? err.message : 'Video upload failed.',
      );
      return null;
    } finally {
      setUploadingFor(null);
      setVideoUploadPct(null);
    }
  };

  const updateBlock = (
    blockId: string,
    updater: (block: LessonContentBlock) => LessonContentBlock,
  ) => {
    onChange({
      ...draft,
      blocks: draft.blocks.map((b) => (b.id === blockId ? updater(b) : b)),
    });
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draft.blocks.length) return;
    const copy = [...draft.blocks];
    const [removed] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, removed);
    onChange({ ...draft, blocks: copy });
  };

  const removeBlock = (blockId: string) => {
    onChange({
      ...draft,
      blocks: draft.blocks.filter((b) => b.id !== blockId),
    });
  };

  const addBlock = (kind: LessonContentBlock['kind']) => {
    let newBlock: LessonContentBlock;
    switch (kind) {
      case 'heading':
        newBlock = {
          id: makeId('hd'),
          kind: 'heading',
          title: 'Section Heading',
          subtitle: '',
        };
        break;
      case 'text':
        newBlock = {
          id: makeId('txt'),
          kind: 'text',
          title: '',
          markdown: '',
        };
        break;
      case 'callout':
        newBlock = {
          id: makeId('note'),
          kind: 'callout',
          tone: 'info',
          title: 'Key Takeaway',
          body: 'Highlight important instructions or real-world examples here.',
        };
        break;
      case 'image':
        newBlock = {
          id: makeId('img'),
          kind: 'image',
          title: 'Concept Diagram',
          caption: '',
        };
        break;
      case 'video':
        newBlock = {
          id: makeId('vid'),
          kind: 'video',
          title: 'Lesson Walkthrough Video',
          transcript: '',
        };
        break;
      case 'document':
        newBlock = {
          id: makeId('doc'),
          kind: 'document',
          title: 'Reference Guide / Worksheet',
          fileName: 'workbook.pdf',
        };
        break;
      case 'quiz':
        newBlock = {
          id: makeId('quiz'),
          kind: 'quiz',
          title: 'Knowledge Check',
          passingScorePercent: 70,
          questions: [
            {
              id: makeId('q'),
              prompt: 'Check learner comprehension with a multiple-choice question:',
              options: ['Option A', 'Option B', 'Option C'],
              correctIndex: 0,
              explanation: 'Brief explanation shown right after checking answer.',
            },
          ],
        };
        break;
      case 'coding':
        newBlock = {
          id: makeId('code'),
          kind: 'coding',
          title: 'Interactive Coding Challenge',
          language: CodingLanguage.JAVASCRIPT,
          promptMarkdown:
            'Write a function `solve(a, b)` that returns the expected computed value.',
          functionName: 'solve',
          starterCode: 'function solve(a, b) {\n  // Write your solution here\n  return a + b;\n}',
          solutionHint: 'Check edge cases for negative inputs or zero.',
          testCases: [
            {
              id: makeId('tc'),
              name: 'Basic case',
              inputJson: '[2, 3]',
              expectedJson: '5',
              isHidden: false,
            },
            {
              id: makeId('tc'),
              name: 'Hidden edge case',
              inputJson: '[-4, 10]',
              expectedJson: '6',
              isHidden: true,
            },
          ],
        };
        break;
    }

    // Auto-collapse older blocks and expand only the newly added block cleanly
    setExpandedIds(new Set([newBlock.id]));
    onChange({
      ...draft,
      blocks: [...draft.blocks, newBlock],
    });
  };

  const handleAiGenerateQuizBlock = async () => {
    onError?.(null);
    setAiLoading(true);
    try {
      const sourceText = [
        draft.summary,
        ...draft.blocks
          .map((b) => ('markdown' in b ? b.markdown : 'body' in b ? b.body : ''))
          .filter(Boolean),
      ]
        .filter(Boolean)
        .join('\n');

      const res = await fetch('/api/v1/ai/copilot/quiz-summary', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...buildTenantClientHeaders(tenantSlug),
        },
        body: JSON.stringify({
          lessonTitle: draft.title || 'Lesson Concepts',
          lessonContent: sourceText || draft.title || 'Lesson overview',
          questionCount: 3,
          difficulty: 'intermediate',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) {
        onError?.(data.message || 'Unable to generate AI quiz block.');
        return;
      }

      const generatedQuizBlock: LessonContentBlock = {
        id: makeId('quiz'),
        kind: 'quiz',
        title: `${draft.title || 'Lesson'} Knowledge Check`,
        passingScorePercent: 70,
        questions: (data.result.questions || []).map((q: any) => ({
          id: makeId('q'),
          prompt: q.question,
          options: q.options || ['True', 'False'],
          correctIndex: Number(q.correctIndex || 0),
          explanation: q.explanation || '',
        })),
      };

      setExpandedIds(new Set([generatedQuizBlock.id]));
      onChange({
        ...draft,
        blocks: [...draft.blocks, generatedQuizBlock],
      });
      onStatus?.('Added AI-generated interactive quiz block to this lesson.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <CardTitle className="text-base">
            {draft._id ? `Edit Lesson: ${draft.title || 'Untitled'}` : 'Compose Comprehensive Lesson Page'}
          </CardTitle>
          <CardDescription>
            Combine hero covers, structured text, images, videos, quizzes, and
            coding challenges on a single interactive lesson page.
          </CardDescription>
        </div>
        {draft._id && onResetNew ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onResetNew}
          >
            + Switch to New Lesson
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="pt-5">
        <form onSubmit={onSubmit} className="space-y-6">
          {/* Core Lesson Settings */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="builderModule">Module / Unit</Label>
              <Select
                value={draft.moduleId || undefined}
                onValueChange={(value) =>
                  onChange({ ...draft, moduleId: value })
                }
              >
                <SelectTrigger id="builderModule">
                  <SelectValue placeholder="Select module..." />
                </SelectTrigger>
                <SelectContent>
                  {modules.map((m) => (
                    <SelectItem key={m._id} value={m._id}>
                      {m.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="builderFormat">Lesson Mode</Label>
              <Select
                value={draft.type}
                onValueChange={(value) => {
                  const nextType = value as LessonType;
                  let nextBlocks = draft.blocks;
                  if (
                    nextType === LessonType.CODING &&
                    !draft.blocks.some((b) => b.kind === 'coding')
                  ) {
                    nextBlocks = [
                      ...draft.blocks,
                      {
                        id: makeId('code'),
                        kind: 'coding',
                        title: draft.title || 'Coding Challenge',
                        language: CodingLanguage.JAVASCRIPT,
                        promptMarkdown:
                          'Implement `solve(...)` to compute the required result.',
                        functionName: 'solve',
                        starterCode:
                          'function solve(a, b) {\n  return a + b;\n}',
                        solutionHint: '',
                        testCases: [
                          {
                            id: makeId('tc'),
                            name: 'Sample Case 1',
                            inputJson: '[2, 3]',
                            expectedJson: '5',
                            isHidden: false,
                          },
                        ],
                      },
                    ];
                  }
                  onChange({ ...draft, type: nextType, blocks: nextBlocks });
                }}
              >
                <SelectTrigger id="builderFormat">
                  <SelectValue placeholder="Choose lesson mode" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={LessonType.RICH}>
                    Interactive Lesson (Text + Images + Video + Quiz)
                  </SelectItem>
                  <SelectItem value={LessonType.CODING}>
                    Coding Challenge Sandbox Lesson
                  </SelectItem>
                  <SelectItem value={LessonType.VIDEO}>
                    Video-First Lesson
                  </SelectItem>
                  <SelectItem value={LessonType.ARTICLE}>
                    Article / Reading
                  </SelectItem>
                  <SelectItem value={LessonType.DOCUMENT}>
                    Downloadable Workbook / PDF
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="builderTitle">Lesson Title</Label>
              <Input
                id="builderTitle"
                required
                value={draft.title}
                onChange={(e) => onChange({ ...draft, title: e.target.value })}
                placeholder="e.g. 4.2.11 Absorption Pricing: Pros and Cons"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="builderSubtitle">Section Tag / Subtitle</Label>
              <Input
                id="builderSubtitle"
                value={draft.subtitle}
                onChange={(e) =>
                  onChange({ ...draft, subtitle: e.target.value })
                }
                placeholder="e.g. 4.2 Setting the Price & Marginal Cost"
              />
            </div>

            <div className="flex items-end gap-4">
              <div className="w-32 space-y-1.5">
                <Label htmlFor="builderMinutes">Est. Minutes</Label>
                <Input
                  id="builderMinutes"
                  type="number"
                  min={1}
                  max={600}
                  value={draft.durationMinutes}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      durationMinutes: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </div>
              <label className="flex h-10 items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draft.isPreview}
                  onChange={(e) =>
                    onChange({ ...draft, isPreview: e.target.checked })
                  }
                />
                Free Preview Lesson
              </label>
            </div>
          </div>

          {/* Hero Cover Banner Upload (Collapsible) */}
          <div className="rounded-lg border border-border bg-muted/20">
            <button
              type="button"
              onClick={() => setShowBannerConfig((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left"
            >
              <div>
                <span className="text-xs font-semibold text-foreground">
                  Lesson Hero Cover Image
                </span>
                <span className="ml-2 text-[11px] text-muted-foreground">
                  {draft.bannerPreviewUrl ? 'Banner attached' : 'Optional Rise-style header photo'}
                </span>
              </div>
              {showBannerConfig ? (
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              )}
            </button>

            {showBannerConfig ? (
              <div className="space-y-2 border-t border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-muted-foreground">
                    Upload a wide banner photo or paste an external image URL.
                  </p>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingFor === 'banner' ? 'Uploading...' : 'Upload Banner'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const res = await uploadToStorage(f, 'banner');
                        if (res) {
                          onChange({
                            ...draft,
                            bannerImageKey: res.key,
                            bannerPreviewUrl: res.url,
                          });
                        }
                      }}
                    />
                  </label>
                </div>
                <Input
                  value={draft.bannerImageUrl}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      bannerImageUrl: e.target.value,
                      bannerPreviewUrl: e.target.value || draft.bannerPreviewUrl,
                    })
                  }
                  placeholder="Optional public cover image URL (https://...)"
                />
                {draft.bannerPreviewUrl ? (
                  <div className="relative overflow-hidden rounded-lg border border-border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={draft.bannerPreviewUrl}
                      alt="Lesson cover preview"
                      className="h-24 w-full object-cover"
                    />
                    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/75 via-black/35 to-transparent p-3 text-white">
                      <p className="text-sm font-bold">
                        {draft.title || 'Lesson Title Preview'}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {draft.type === LessonType.VIDEO ||
          draft.type === LessonType.DOCUMENT ? (
            <div className="space-y-3 rounded-lg border border-border p-4">
              <Label className="text-xs font-semibold">
                {draft.type === LessonType.VIDEO
                  ? 'Primary Lesson Video (Adaptive HLS / URL)'
                  : 'Primary Workbook / Document Upload'}
              </Label>
              <div className="flex flex-wrap items-center gap-2">
                {draft.type === LessonType.VIDEO ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setVideoPickerTarget('primary')}
                    >
                      <Film className="mr-1.5 h-3.5 w-3.5" />
                      Choose from Video Library
                    </Button>
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-muted/50 px-3 text-xs font-medium hover:bg-muted">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingFor === 'primary' && videoUploadPct !== null
                        ? `Uploading ${videoUploadPct}%`
                        : 'Upload Video (Auto-HLS)'}
                      <input
                        type="file"
                        accept="video/*"
                        className="sr-only"
                        disabled={Boolean(uploadingFor)}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const vid = await uploadHlsVideo(f, 'primary');
                          if (vid) {
                            onChange({
                              ...draft,
                              primaryVideoAssetId: vid.id,
                              primaryFileName: vid.title,
                            });
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </>
                ) : (
                  <Input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await uploadToStorage(f, 'primary');
                      if (res) {
                        onChange({
                          ...draft,
                          primaryAssetKey: res.key,
                          primaryFileName: f.name,
                        });
                      }
                    }}
                    className="max-w-xs cursor-pointer"
                  />
                )}
                {draft.primaryVideoAssetId ? (
                  <Badge variant="default" className="gap-1.5">
                    <span>
                      HLS Video: {draft.primaryFileName || draft.primaryVideoAssetId}
                    </span>
                    <button
                      type="button"
                      aria-label="Detach video"
                      onClick={() =>
                        onChange({
                          ...draft,
                          primaryVideoAssetId: '',
                          primaryFileName: '',
                        })
                      }
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ) : draft.primaryAssetKey ? (
                  <Badge variant="outline">{draft.primaryAssetKey}</Badge>
                ) : null}
              </div>
              <Input
                value={draft.primaryExternalUrl}
                onChange={(e) =>
                  onChange({ ...draft, primaryExternalUrl: e.target.value })
                }
                placeholder="Or paste direct MP4 / YouTube / Vimeo link URL"
              />
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="builderSummary">
              {draft.type === LessonType.VIDEO
                ? 'Video Transcript / Overview'
                : 'Lesson Intro Summary'}
            </Label>
            <Textarea
              id="builderSummary"
              rows={2}
              value={draft.summary}
              onChange={(e) => onChange({ ...draft, summary: e.target.value })}
              placeholder="Brief overview or learning objectives displayed under the lesson banner..."
            />
          </div>

          {/* Modular Section Blocks */}
          {draft.type !== LessonType.DOCUMENT ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Lesson Sections ({draft.blocks.length})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Click any section header to expand or collapse while editing.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {draft.blocks.length > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExpandedIds(
                          expandedIds.size > 0
                            ? new Set()
                            : new Set(draft.blocks.map((b) => b.id)),
                        )
                      }
                    >
                      {expandedIds.size > 0 ? 'Collapse All' : 'Expand All'}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={aiLoading}
                    onClick={handleAiGenerateQuizBlock}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiLoading ? 'Generating...' : 'AI Add Quiz Block'}
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5">
                {draft.blocks.map((block, index) => {
                  const isOpen = expandedIds.has(block.id);
                  return (
                  <div
                    key={block.id}
                    className="rounded-lg border border-border bg-background shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleBlockExpand(block.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <Badge variant="secondary" className="shrink-0 uppercase">
                          {index + 1}. {block.kind}
                        </Badge>
                        <span className="truncate text-xs text-muted-foreground">
                          {getBlockSummary(block)}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={index === 0}
                          onClick={() => moveBlock(index, -1)}
                          aria-label="Move block up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={index === draft.blocks.length - 1}
                          onClick={() => moveBlock(index, 1)}
                          aria-label="Move block down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => removeBlock(block.id)}
                          aria-label="Remove block"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>

                    {isOpen ? (
                    <div className="border-t border-border/60 p-4">

                    {block.kind === 'heading' ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input
                          value={block.title}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'heading'
                                ? { ...b, title: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Section Heading"
                        />
                        <Input
                          value={block.subtitle || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'heading'
                                ? { ...b, subtitle: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Optional subtitle"
                        />
                      </div>
                    ) : null}

                    {block.kind === 'text' ? (
                      <div className="space-y-2">
                        <Input
                          value={block.title || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'text'
                                ? { ...b, title: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Optional section sub-heading (e.g. Core Concept)"
                        />
                        <Textarea
                          rows={5}
                          value={block.markdown}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'text'
                                ? { ...b, markdown: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Write markdown lesson notes (## Headings, **bold**, bullet points, comparisons)..."
                        />
                      </div>
                    ) : null}

                    {block.kind === 'callout' ? (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <Select
                            value={block.tone}
                            onValueChange={(value) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'callout'
                                  ? {
                                      ...b,
                                      tone: value as 'info' | 'tip' | 'warning',
                                    }
                                  : b,
                              )
                            }
                          >
                            <SelectTrigger className="h-9 w-[160px] text-xs">
                              <SelectValue placeholder="Callout tone" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="info">Info Notice</SelectItem>
                              <SelectItem value="tip">Pro Tip</SelectItem>
                              <SelectItem value="warning">
                                Warning / Caution
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <Input
                            value={block.title || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'callout'
                                  ? { ...b, title: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Callout title"
                          />
                        </div>
                        <Textarea
                          rows={2}
                          value={block.body}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'callout'
                                ? { ...b, body: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Notice text (e.g. Click Play below to watch the breakdown...)"
                        />
                      </div>
                    ) : null}

                    {block.kind === 'image' ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            value={block.title || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'image'
                                  ? { ...b, title: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Image title"
                            className="flex-1"
                          />
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-input bg-muted/50 px-3 py-2 text-xs font-medium hover:bg-muted">
                            <Upload className="h-3.5 w-3.5" />
                            {uploadingFor === block.id ? 'Uploading...' : 'Upload Image'}
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const res = await uploadToStorage(f, block.id);
                                if (res) {
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'image'
                                      ? {
                                          ...b,
                                          assetKey: res.key,
                                          signedUrl: res.url,
                                        }
                                      : b,
                                  );
                                }
                              }}
                            />
                          </label>
                        </div>
                        <Input
                          value={block.imageUrl || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'image'
                                ? { ...b, imageUrl: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Or paste external image URL (https://...)"
                        />
                        <Input
                          value={block.caption || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'image'
                                ? { ...b, caption: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Caption (e.g. Figure 4.2 — Absorption Cost Curve)"
                        />
                        {block.signedUrl || block.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={block.signedUrl || block.imageUrl}
                            alt={block.caption || block.title || 'Preview'}
                            className="max-h-40 rounded-md border border-border object-contain"
                          />
                        ) : null}
                      </div>
                    ) : null}

                    {block.kind === 'video' ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            value={block.title || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'video'
                                  ? { ...b, title: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Video section heading"
                            className="min-w-[180px] flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setVideoPickerTarget(block.id)}
                          >
                            <Film className="mr-1 h-3.5 w-3.5" />
                            Library
                          </Button>
                          <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-input bg-muted/50 px-3 text-xs font-medium hover:bg-muted">
                            <Upload className="h-3.5 w-3.5" />
                            {uploadingFor === block.id && videoUploadPct !== null
                              ? `${videoUploadPct}%`
                              : 'Upload Video'}
                            <input
                              type="file"
                              accept="video/*"
                              className="sr-only"
                              disabled={Boolean(uploadingFor)}
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const vid = await uploadHlsVideo(f, block.id);
                                if (vid) {
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'video'
                                      ? {
                                          ...b,
                                          videoAssetId: vid.id,
                                          title: b.title || vid.title,
                                          playbackStatus: vid.status,
                                        }
                                      : b,
                                  );
                                }
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                        {block.videoAssetId ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs">
                            <span className="truncate font-medium text-foreground">
                              Linked HLS Video ID: <code>{block.videoAssetId}</code>
                              {block.playbackStatus ? ` · ${block.playbackStatus}` : ''}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-xs"
                              onClick={() =>
                                updateBlock(block.id, (b) =>
                                  b.kind === 'video'
                                    ? {
                                        ...b,
                                        videoAssetId: undefined,
                                        hlsStreamUrl: undefined,
                                        playbackStatus: undefined,
                                      }
                                    : b,
                                )
                              }
                            >
                              Detach
                            </Button>
                          </div>
                        ) : null}
                        <Input
                          value={block.externalUrl || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'video'
                                ? { ...b, externalUrl: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Or paste MP4 / YouTube / Vimeo embed URL"
                        />
                        <Textarea
                          rows={2}
                          value={block.transcript || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'video'
                                ? { ...b, transcript: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Optional video transcript (indexed automatically for AI Study Tutor)"
                        />
                      </div>
                    ) : null}

                    {block.kind === 'document' ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            value={block.title || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'document'
                                  ? { ...b, title: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Worksheet / Reading title"
                            className="flex-1"
                          />
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-input bg-muted/50 px-3 py-2 text-xs font-medium hover:bg-muted">
                            <Upload className="h-3.5 w-3.5" /> Upload PDF
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.ppt,.pptx,.csv,.xlsx"
                              className="sr-only"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const res = await uploadToStorage(f, block.id);
                                if (res) {
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'document'
                                      ? {
                                          ...b,
                                          assetKey: res.key,
                                          fileName: f.name,
                                          signedUrl: res.url,
                                        }
                                      : b,
                                  );
                                }
                              }}
                            />
                          </label>
                        </div>
                        <Input
                          value={block.fileUrl || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'document'
                                ? { ...b, fileUrl: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Or paste external document URL"
                        />
                      </div>
                    ) : null}

                    {block.kind === 'quiz' ? (
                      <div className="space-y-3">
                        <Input
                          value={block.title}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'quiz'
                                ? { ...b, title: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Quiz section title"
                        />
                        {block.questions.map((q, qIdx) => (
                          <div
                            key={q.id}
                            className="space-y-2 rounded-md border border-border bg-muted/30 p-3"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold">
                                Question {qIdx + 1}
                              </span>
                              {block.questions.length > 1 ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    updateBlock(block.id, (b) =>
                                      b.kind === 'quiz'
                                        ? {
                                            ...b,
                                            questions: b.questions.filter(
                                              (item) => item.id !== q.id,
                                            ),
                                          }
                                        : b,
                                    )
                                  }
                                >
                                  Remove
                                </Button>
                              ) : null}
                            </div>
                            <Input
                              value={q.prompt}
                              onChange={(e) =>
                                updateBlock(block.id, (b) =>
                                  b.kind === 'quiz'
                                    ? {
                                        ...b,
                                        questions: b.questions.map((item) =>
                                          item.id === q.id
                                            ? { ...item, prompt: e.target.value }
                                            : item,
                                        ),
                                      }
                                    : b,
                                )
                              }
                              placeholder="Enter quiz question..."
                            />
                            <div className="space-y-1.5">
                              {q.options.map((opt, optIdx) => (
                                <div key={optIdx} className="flex items-center gap-1.5">
                                  <input
                                    type="radio"
                                    name={`correct-${q.id}`}
                                    checked={q.correctIndex === optIdx}
                                    onChange={() =>
                                      updateBlock(block.id, (b) =>
                                        b.kind === 'quiz'
                                          ? {
                                              ...b,
                                              questions: b.questions.map((item) =>
                                                item.id === q.id
                                                  ? { ...item, correctIndex: optIdx }
                                                  : item,
                                              ),
                                            }
                                          : b,
                                      )
                                    }
                                    title="Mark as correct option"
                                  />
                                  <Input
                                    value={opt}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) =>
                                        b.kind === 'quiz'
                                          ? {
                                              ...b,
                                              questions: b.questions.map((item) =>
                                                item.id === q.id
                                                  ? {
                                                      ...item,
                                                      options: item.options.map((o, i) =>
                                                        i === optIdx ? e.target.value : o,
                                                      ),
                                                    }
                                                  : item,
                                              ),
                                            }
                                          : b,
                                      )
                                    }
                                    placeholder={`Option ${optIdx + 1}`}
                                  />
                                  {q.options.length > 2 ? (
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      aria-label="Remove option"
                                      onClick={() =>
                                        updateBlock(block.id, (b) =>
                                          b.kind === 'quiz'
                                            ? {
                                                ...b,
                                                questions: b.questions.map((item) => {
                                                  if (item.id !== q.id) return item;
                                                  const nextOpts = item.options.filter(
                                                    (_o, i) => i !== optIdx,
                                                  );
                                                  const nextCorrect =
                                                    item.correctIndex >= nextOpts.length
                                                      ? nextOpts.length - 1
                                                      : item.correctIndex > optIdx
                                                        ? item.correctIndex - 1
                                                        : item.correctIndex;
                                                  return {
                                                    ...item,
                                                    options: nextOpts,
                                                    correctIndex: Math.max(0, nextCorrect),
                                                  };
                                                }),
                                              }
                                            : b,
                                        )
                                      }
                                    >
                                      <X className="h-3.5 w-3.5 text-muted-foreground" />
                                    </Button>
                                  ) : null}
                                </div>
                              ))}
                              {q.options.length < 6 ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-primary"
                                  onClick={() =>
                                    updateBlock(block.id, (b) =>
                                      b.kind === 'quiz'
                                        ? {
                                            ...b,
                                            questions: b.questions.map((item) =>
                                              item.id === q.id
                                                ? {
                                                    ...item,
                                                    options: [
                                                      ...item.options,
                                                      `Option ${item.options.length + 1}`,
                                                    ],
                                                  }
                                                : item,
                                            ),
                                          }
                                        : b,
                                    )
                                  }
                                >
                                  <Plus className="h-3 w-3" /> Add Option ({q.options.length}/6)
                                </Button>
                              ) : null}
                            </div>
                            <Input
                              value={q.explanation || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) =>
                                  b.kind === 'quiz'
                                    ? {
                                        ...b,
                                        questions: b.questions.map((item) =>
                                          item.id === q.id
                                            ? { ...item, explanation: e.target.value }
                                            : item,
                                        ),
                                      }
                                    : b,
                                )
                              }
                              placeholder="Explanation after checking answer"
                            />
                          </div>
                        ))}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'quiz'
                                ? {
                                    ...b,
                                    questions: [
                                      ...b.questions,
                                      {
                                        id: makeId('q'),
                                        prompt: '',
                                        options: ['Option A', 'Option B', 'Option C'],
                                        correctIndex: 0,
                                        explanation: '',
                                      },
                                    ],
                                  }
                                : b,
                            )
                          }
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Question
                        </Button>
                      </div>
                    ) : null}

                    {block.kind === 'coding' ? (
                      <div className="space-y-3">
                        <div className="grid gap-2 sm:grid-cols-3">
                          <Input
                            value={block.title}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'coding'
                                  ? { ...b, title: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Challenge title"
                            className="sm:col-span-2"
                          />
                          <Select
                            value={block.language}
                            onValueChange={(value) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'coding'
                                  ? {
                                      ...b,
                                      language: value as CodingLanguage,
                                    }
                                  : b,
                              )
                            }
                          >
                            <SelectTrigger className="h-10 text-xs">
                              <SelectValue placeholder="Language" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={CodingLanguage.JAVASCRIPT}>
                                JavaScript (Live Browser Sandbox)
                              </SelectItem>
                              <SelectItem value={CodingLanguage.PYTHON}>
                                Python (Preview / Future Judge API)
                              </SelectItem>
                              <SelectItem value={CodingLanguage.SQL}>
                                SQL (Preview / Future Judge API)
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <Textarea
                          rows={3}
                          value={block.promptMarkdown}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.kind === 'coding'
                                ? { ...b, promptMarkdown: e.target.value }
                                : b,
                            )
                          }
                          placeholder="Problem statement & constraints..."
                        />

                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input
                            value={block.functionName}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'coding'
                                  ? { ...b, functionName: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Entry function name (e.g. solve)"
                          />
                          <Input
                            value={block.solutionHint || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'coding'
                                  ? { ...b, solutionHint: e.target.value }
                                  : b,
                              )
                            }
                            placeholder="Optional learner hint"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">Starter Code</Label>
                          <Textarea
                            rows={4}
                            className="font-mono text-xs"
                            value={block.starterCode}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'coding'
                                  ? { ...b, starterCode: e.target.value }
                                  : b,
                              )
                            }
                          />
                        </div>

                        <div className="space-y-2">
                          <Label className="text-xs">
                            Test Cases (JSON input args array → JSON expected return)
                          </Label>
                          {block.testCases.map((tc) => (
                            <div
                              key={tc.id}
                              className="grid gap-2 rounded border border-border bg-muted/30 p-2 sm:grid-cols-12"
                            >
                              <Input
                                value={tc.name}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'coding'
                                      ? {
                                          ...b,
                                          testCases: b.testCases.map((item) =>
                                            item.id === tc.id
                                              ? { ...item, name: e.target.value }
                                              : item,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                                placeholder="Case name"
                                className="sm:col-span-3"
                              />
                              <Input
                                value={tc.inputJson}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'coding'
                                      ? {
                                          ...b,
                                          testCases: b.testCases.map((item) =>
                                            item.id === tc.id
                                              ? { ...item, inputJson: e.target.value }
                                              : item,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                                placeholder='Args JSON e.g. [10, 20]'
                                className="font-mono text-xs sm:col-span-4"
                              />
                              <Input
                                value={tc.expectedJson}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) =>
                                    b.kind === 'coding'
                                      ? {
                                          ...b,
                                          testCases: b.testCases.map((item) =>
                                            item.id === tc.id
                                              ? { ...item, expectedJson: e.target.value }
                                              : item,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                                placeholder='Expected JSON e.g. 30'
                                className="font-mono text-xs sm:col-span-3"
                              />
                              <div className="flex items-center justify-between gap-1 sm:col-span-2">
                                <label className="flex items-center gap-1 text-[11px]">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(tc.isHidden)}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) =>
                                        b.kind === 'coding'
                                          ? {
                                              ...b,
                                              testCases: b.testCases.map((item) =>
                                                item.id === tc.id
                                                  ? { ...item, isHidden: e.target.checked }
                                                  : item,
                                              ),
                                            }
                                          : b,
                                      )
                                    }
                                  />
                                  Hidden
                                </label>
                                {block.testCases.length > 1 ? (
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    onClick={() =>
                                      updateBlock(block.id, (b) =>
                                        b.kind === 'coding'
                                          ? {
                                              ...b,
                                              testCases: b.testCases.filter(
                                                (item) => item.id !== tc.id,
                                              ),
                                            }
                                          : b,
                                      )
                                    }
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                          ))}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              updateBlock(block.id, (b) =>
                                b.kind === 'coding'
                                  ? {
                                      ...b,
                                      testCases: [
                                        ...b.testCases,
                                        {
                                          id: makeId('tc'),
                                          name: `Test Case ${b.testCases.length + 1}`,
                                          inputJson: '[]',
                                          expectedJson: 'null',
                                          isHidden: false,
                                        },
                                      ],
                                    }
                                  : b,
                              )
                            }
                          >
                            <Plus className="h-3.5 w-3.5" /> Add Test Case
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    </div>
                    ) : null}
                  </div>
                  );
                })}
              </div>

              {/* Block Palette Toolbar */}
              <div className="rounded-lg border border-dashed border-border bg-muted/20 p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  + Add Content Section to This Lesson
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('heading')}
                  >
                    <Heading className="h-3.5 w-3.5" /> Heading
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('text')}
                  >
                    <FileText className="h-3.5 w-3.5" /> Text Section
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('callout')}
                  >
                    <Info className="h-3.5 w-3.5" /> Callout
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('image')}
                  >
                    <ImageIcon className="h-3.5 w-3.5" /> Image
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('video')}
                  >
                    <PlayCircle className="h-3.5 w-3.5" /> Video
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('document')}
                  >
                    <Upload className="h-3.5 w-3.5" /> File / PDF
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('quiz')}
                  >
                    <HelpCircle className="h-3.5 w-3.5" /> Inline Quiz
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock('coding')}
                  >
                    <Code2 className="h-3.5 w-3.5" /> Coding Challenge
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={saving}>
            {saving
              ? 'Saving Lesson...'
              : draft._id
                ? 'Save Lesson Changes'
                : 'Add Lesson to Module'}
          </Button>
        </form>
      </CardContent>

      <VideoLibraryPickerDialog
        open={Boolean(videoPickerTarget)}
        tenantSlug={tenantSlug}
        selectedVideoId={
          videoPickerTarget === 'primary'
            ? draft.primaryVideoAssetId
            : (
                draft.blocks.find((b) => b.id === videoPickerTarget) as
                  | Extract<LessonContentBlock, { kind: 'video' }>
                  | undefined
              )?.videoAssetId
        }
        onClose={() => setVideoPickerTarget(null)}
        onSelect={(video) => {
          const durationMin =
            video.durationSeconds > 0
              ? Math.max(1, Math.round(video.durationSeconds / 60))
              : draft.durationMinutes;

          if (videoPickerTarget === 'primary') {
            onChange({
              ...draft,
              primaryVideoAssetId: video.id,
              primaryFileName: video.title,
              durationMinutes: durationMin,
            });
          } else if (videoPickerTarget) {
            onChange({
              ...draft,
              durationMinutes: durationMin,
              blocks: draft.blocks.map((b) =>
                b.id === videoPickerTarget && b.kind === 'video'
                  ? {
                      ...b,
                      videoAssetId: video.id,
                      title: b.title || video.title,
                      playbackStatus: video.status,
                    }
                  : b,
              ),
            });
          }
          onStatus?.(`Linked HLS video "${video.title}".`);
        }}
      />
    </Card>
  );
}
