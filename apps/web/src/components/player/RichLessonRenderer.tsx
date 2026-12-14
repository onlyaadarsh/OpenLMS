'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  HelpCircle,
  Info,
  Lightbulb,
  PlayCircle,
  XCircle,
} from 'lucide-react';
import {
  CodingLanguage,
  type InlineQuizQuestion,
  type LessonContentBlock,
  LessonType,
} from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CodingChallengeRunner } from '@/components/player/CodingChallengeRunner';
import { HlsVideoPlayer } from '@/components/player/HlsVideoPlayer';
import { cn } from '@/lib/utils';

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function FormattedMarkdown({ content }: { content: string }) {
  const lines = String(content || '').split('\n');
  const elements: React.ReactNode[] = [];
  let inCodeFence = false;
  let codeLines: string[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trimEnd();
    if (line.trim().startsWith('```')) {
      if (!inCodeFence) {
        inCodeFence = true;
        codeLines = [];
      } else {
        elements.push(
          <pre
            key={`code-${idx}`}
            className="my-3 overflow-x-auto rounded-lg bg-zinc-950 p-3.5 font-mono text-xs text-zinc-100"
          >
            {codeLines.join('\n')}
          </pre>,
        );
        inCodeFence = false;
      }
      return;
    }

    if (inCodeFence) {
      codeLines.push(rawLine);
      return;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      elements.push(<div key={`sp-${idx}`} className="h-2" />);
      return;
    }
    if (trimmed.startsWith('### ')) {
      elements.push(
        <h4 key={idx} className="mt-4 text-sm font-semibold text-foreground">
          {renderInlineBold(trimmed.slice(4))}
        </h4>,
      );
      return;
    }
    if (trimmed.startsWith('## ')) {
      elements.push(
        <h3
          key={idx}
          className="mt-5 font-heading text-lg font-semibold text-foreground"
        >
          {renderInlineBold(trimmed.slice(3))}
        </h3>,
      );
      return;
    }
    if (trimmed.startsWith('# ')) {
      elements.push(
        <h2
          key={idx}
          className="mt-5 font-heading text-xl font-bold text-foreground"
        >
          {renderInlineBold(trimmed.slice(2))}
        </h2>,
      );
      return;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      elements.push(
        <div key={idx} className="flex items-start gap-2 pl-2 text-sm leading-relaxed text-foreground">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
          <span>{renderInlineBold(trimmed.slice(2))}</span>
        </div>,
      );
      return;
    }

    elements.push(
      <p key={idx} className="text-sm leading-7 text-foreground/90">
        {renderInlineBold(line)}
      </p>,
    );
  });

  return <div className="space-y-1">{elements}</div>;
}

function getEmbeddableVideoUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
    }
    if (parsed.hostname === 'youtu.be') {
      const id = parsed.pathname.slice(1);
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (parsed.hostname.includes('vimeo.com')) {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

function InlineQuizCard({
  title,
  passingScorePercent,
  questions,
  onSaveScore,
}: {
  title: string;
  passingScorePercent: number;
  questions: InlineQuizQuestion[];
  onSaveScore?: (scorePercent: number, passed: boolean) => Promise<void> | void;
}) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [checked, setChecked] = useState(false);

  const handleCheck = async () => {
    setChecked(true);
    const correctCount = questions.filter(
      (q) => selected[q.id] === q.correctIndex,
    ).length;
    const score = Math.round((correctCount / Math.max(1, questions.length)) * 100);
    await onSaveScore?.(score, score >= passingScorePercent);
  };

  const correctCount = questions.filter(
    (q) => selected[q.id] === q.correctIndex,
  ).length;
  const scorePercent = Math.round(
    (correctCount / Math.max(1, questions.length)) * 100,
  );
  const passed = scorePercent >= passingScorePercent;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-primary" />
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
        </div>
        {checked ? (
          <Badge variant={passed ? 'default' : 'outline'}>
            Score: {scorePercent}% ({correctCount}/{questions.length})
          </Badge>
        ) : (
          <Badge variant="outline">Pass threshold: {passingScorePercent}%</Badge>
        )}
      </div>

      <div className="space-y-5">
        {questions.map((q, qIdx) => {
          const picked = selected[q.id];
          const isRight = picked === q.correctIndex;
          return (
            <div key={q.id} className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                {qIdx + 1}. {q.prompt}
              </p>
              <div className="space-y-1.5">
                {q.options.map((opt, optIdx) => {
                  const isSelected = picked === optIdx;
                  const showCorrect = checked && optIdx === q.correctIndex;
                  const showWrong = checked && isSelected && !showCorrect;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => {
                        setSelected((prev) => ({ ...prev, [q.id]: optIdx }));
                        setChecked(false);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors',
                        showCorrect
                          ? 'border-emerald-500 bg-emerald-500/10 font-medium'
                          : showWrong
                            ? 'border-destructive bg-destructive/10'
                            : isSelected
                              ? 'border-primary bg-primary/10 font-medium'
                              : 'border-border hover:bg-muted/40',
                      )}
                    >
                      <span>{opt}</span>
                      {showCorrect ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : showWrong ? (
                        <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {checked && q.explanation ? (
                <div
                  className={cn(
                    'rounded-md border px-3 py-2 text-xs',
                    isRight
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'border-amber-500/30 bg-amber-500/5',
                  )}
                >
                  {q.explanation}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button type="button" onClick={handleCheck}>
          Check Answers
        </Button>
      </div>
    </div>
  );
}

export interface RichLessonRendererProps {
  lessonType: string;
  lessonTitle: string;
  content: Record<string, any>;
  initialSavedCode?: string;
  initialVideoPositionSeconds?: number;
  onSaveQuizScore?: (scorePercent: number, passed: boolean) => Promise<void> | void;
  onSaveVideoProgress?: (positionSeconds: number, durationSeconds: number) => void;
  onVideoEnded?: () => void;
  onRefreshVideoStream?: (videoAssetId: string) => Promise<string | null>;
  onSubmitCodingSolution?: (payload: {
    code: string;
    language: CodingLanguage;
    passedCount: number;
    totalCount: number;
    allPassed: boolean;
  }) => Promise<void> | void;
}

export function RichLessonRenderer({
  lessonType,
  lessonTitle,
  content,
  initialSavedCode,
  initialVideoPositionSeconds = 0,
  onSaveQuizScore,
  onSaveVideoProgress,
  onVideoEnded,
  onRefreshVideoStream,
  onSubmitCodingSolution,
}: RichLessonRendererProps) {
  const blocks: LessonContentBlock[] = Array.isArray(content.blocks)
    ? content.blocks
    : [];

  const renderVideoMedia = (params: {
    signedUrl?: string;
    externalUrl?: string;
    hlsStreamUrl?: string;
    posterSignedUrl?: string;
    playbackStatus?: string;
    videoAssetId?: string;
    captions?: Array<any>;
  }) => {
    const embedUrl = getEmbeddableVideoUrl(params.externalUrl);
    if (embedUrl) {
      return (
        <iframe
          src={embedUrl}
          title={lessonTitle}
          className="aspect-video w-full rounded-xl border border-border bg-black"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      );
    }

    if (params.hlsStreamUrl || params.signedUrl || params.externalUrl) {
      return (
        <HlsVideoPlayer
          hlsUrl={params.hlsStreamUrl}
          fallbackUrl={params.signedUrl || params.externalUrl}
          posterUrl={params.posterSignedUrl}
          captions={params.captions}
          title={lessonTitle}
          initialPositionSeconds={initialVideoPositionSeconds}
          onProgressPosition={onSaveVideoProgress}
          onEnded={onVideoEnded}
          onRefreshStreamUrl={
            params.videoAssetId && onRefreshVideoStream
              ? () => onRefreshVideoStream(params.videoAssetId!)
              : undefined
          }
        />
      );
    }

    if (
      params.videoAssetId &&
      params.playbackStatus &&
      params.playbackStatus !== 'ready'
    ) {
      return (
        <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-xl border border-border bg-muted/40 p-6 text-center">
          <PlayCircle className="h-10 w-10 text-primary" />
          <p className="text-sm font-medium text-foreground">
            {params.playbackStatus === 'failed'
              ? 'Video processing failed'
              : 'Video is processing for adaptive HLS streaming'}
          </p>
          <p className="text-xs text-muted-foreground">
            Current status: {params.playbackStatus}. Refresh shortly to watch.
          </p>
        </div>
      );
    }

    return (
      <div className="flex aspect-video items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <PlayCircle className="h-12 w-12" />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {content.summary ? (
        <div className="rounded-xl border border-border bg-muted/25 p-4 text-sm leading-relaxed text-foreground">
          {content.summary}
        </div>
      ) : null}

      {/* Top-level primary media when lesson format is VIDEO or DOCUMENT */}
      {lessonType === LessonType.VIDEO
        ? renderVideoMedia({
            signedUrl: content.signedUrl,
            externalUrl: content.externalUrl,
            hlsStreamUrl: content.hlsStreamUrl,
            posterSignedUrl: content.posterSignedUrl,
            playbackStatus: content.playbackStatus,
            videoAssetId: content.videoAssetId,
            captions: content.captions,
          })
        : null}

      {lessonType === LessonType.DOCUMENT ? (
        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-3">
            <FileText className="h-7 w-7 text-primary" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                {content.fileName || lessonTitle}
              </p>
              <p className="text-xs text-muted-foreground">
                Downloadable course workbook / PDF document
              </p>
            </div>
          </div>
          {content.signedUrl ? (
            <Button asChild size="sm">
              <a href={content.signedUrl} target="_blank" rel="noreferrer">
                <Download className="h-4 w-4" /> Open Document
              </a>
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Legacy plain article fallback if no blocks exist */}
      {lessonType === LessonType.ARTICLE &&
      blocks.length === 0 &&
      content.markdown ? (
        <FormattedMarkdown content={content.markdown} />
      ) : null}

      {/* Top-level coding lesson if blocks don't include a coding block */}
      {lessonType === LessonType.CODING &&
      !blocks.some((b) => b.kind === 'coding') ? (
        <CodingChallengeRunner
          title={lessonTitle}
          language={
            (content.language as CodingLanguage) || CodingLanguage.JAVASCRIPT
          }
          promptMarkdown={content.promptMarkdown || ''}
          functionName={content.functionName || 'solve'}
          starterCode={content.starterCode || ''}
          solutionHint={content.solutionHint}
          testCases={content.testCases || []}
          initialSavedCode={initialSavedCode}
          onSubmitSolution={onSubmitCodingSolution}
        />
      ) : null}

      {/* Stacked Modular Sections (Rise 360 style) */}
      {blocks.map((block) => {
        if (block.kind === 'heading') {
          return (
            <div key={block.id} className="border-b border-border pt-4 pb-2">
              <h2 className="font-heading text-xl font-bold text-foreground">
                {block.title}
              </h2>
              {block.subtitle ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {block.subtitle}
                </p>
              ) : null}
            </div>
          );
        }

        if (block.kind === 'text') {
          return (
            <section key={block.id} className="space-y-2">
              {block.title ? (
                <h3 className="font-heading text-lg font-semibold text-foreground">
                  {block.title}
                </h3>
              ) : null}
              <FormattedMarkdown content={block.markdown} />
            </section>
          );
        }

        if (block.kind === 'callout') {
          const isTip = block.tone === 'tip';
          const isWarn = block.tone === 'warning';
          return (
            <div
              key={block.id}
              className={cn(
                'flex items-start gap-3 rounded-lg border-l-4 p-4 text-sm',
                isWarn
                  ? 'border-l-amber-500 border border-amber-500/30 bg-amber-500/10'
                  : isTip
                    ? 'border-l-emerald-500 border border-emerald-500/30 bg-emerald-500/10'
                    : 'border-l-sky-500 border border-sky-500/30 bg-sky-500/10',
              )}
            >
              {isWarn ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              ) : isTip ? (
                <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
              )}
              <div className="space-y-1">
                {block.title ? (
                  <p className="font-semibold text-foreground">{block.title}</p>
                ) : null}
                <p className="text-foreground/90">{block.body}</p>
              </div>
            </div>
          );
        }

        if (block.kind === 'image') {
          const src = block.signedUrl || block.imageUrl;
          return (
            <figure
              key={block.id}
              className="overflow-hidden rounded-xl border border-border bg-muted/20"
            >
              {block.title ? (
                <div className="border-b border-border px-4 py-2 text-xs font-semibold text-foreground">
                  {block.title}
                </div>
              ) : null}
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={src}
                  alt={block.caption || block.title || lessonTitle}
                  className="max-h-[460px] w-full bg-background object-contain p-2"
                />
              ) : (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No image attached
                </div>
              )}
              {block.caption ? (
                <figcaption className="border-t border-border bg-card px-4 py-2.5 text-center text-xs text-muted-foreground">
                  {block.caption}
                </figcaption>
              ) : null}
            </figure>
          );
        }

        if (block.kind === 'video') {
          return (
            <div key={block.id} className="space-y-2">
              {block.title ? (
                <h3 className="text-base font-semibold text-foreground">
                  {block.title}
                </h3>
              ) : null}
              {renderVideoMedia({
                signedUrl: block.signedUrl,
                externalUrl: block.externalUrl,
                hlsStreamUrl: block.hlsStreamUrl,
                posterSignedUrl: block.posterSignedUrl,
                playbackStatus: block.playbackStatus,
                videoAssetId: block.videoAssetId,
                captions: block.captions,
              })}
            </div>
          );
        }

        if (block.kind === 'document') {
          const href = block.signedUrl || block.fileUrl;
          return (
            <div
              key={block.id}
              className="flex items-center justify-between rounded-xl border border-border bg-card p-4"
            >
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {block.title || block.fileName || 'Lesson Document'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {block.fileName || 'Attached resource'}
                  </p>
                </div>
              </div>
              {href ? (
                <Button asChild size="sm" variant="outline">
                  <a href={href} target="_blank" rel="noreferrer">
                    <Download className="h-4 w-4" /> Download
                  </a>
                </Button>
              ) : null}
            </div>
          );
        }

        if (block.kind === 'quiz') {
          return (
            <InlineQuizCard
              key={block.id}
              title={block.title}
              passingScorePercent={block.passingScorePercent}
              questions={block.questions}
              onSaveScore={onSaveQuizScore}
            />
          );
        }

        if (block.kind === 'coding') {
          return (
            <CodingChallengeRunner
              key={block.id}
              title={block.title}
              language={block.language}
              promptMarkdown={block.promptMarkdown}
              functionName={block.functionName}
              starterCode={block.starterCode}
              solutionHint={block.solutionHint}
              testCases={block.testCases}
              initialSavedCode={initialSavedCode}
              onSubmitSolution={onSubmitCodingSolution}
            />
          );
        }

        return null;
      })}
    </div>
  );
}
