'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Code2,
  EyeOff,
  Lightbulb,
  Play,
  RotateCcw,
  Send,
  Terminal,
  XCircle,
} from 'lucide-react';
import { CodingLanguage, type CodingTestCase } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  type CodeEvaluationSummary,
  defaultCodeEvaluator,
} from '@/lib/coding-sandbox';
import { cn } from '@/lib/utils';

export interface CodingChallengeRunnerProps {
  title: string;
  language: CodingLanguage;
  promptMarkdown: string;
  functionName?: string;
  starterCode: string;
  solutionHint?: string;
  testCases: CodingTestCase[];
  initialSavedCode?: string;
  onSubmitSolution?: (payload: {
    code: string;
    language: CodingLanguage;
    passedCount: number;
    totalCount: number;
    allPassed: boolean;
  }) => Promise<void> | void;
}

export function CodingChallengeRunner({
  title,
  language,
  promptMarkdown,
  functionName = 'solve',
  starterCode,
  solutionHint,
  testCases,
  initialSavedCode,
  onSubmitSolution,
}: CodingChallengeRunnerProps) {
  const [code, setCode] = useState(initialSavedCode || starterCode);
  const [evaluation, setEvaluation] = useState<CodeEvaluationSummary | null>(
    null,
  );
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);

  const visibleCases = testCases.filter((tc) => !tc.isHidden);
  const hiddenCount = testCases.length - visibleCases.length;

  const handleRunSample = async () => {
    setRunning(true);
    setSubmittedNote(null);
    try {
      const summary = await defaultCodeEvaluator.evaluate({
        language,
        code,
        functionName,
        testCases,
        includeHidden: false,
      });
      setEvaluation(summary);
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmittedNote(null);
    try {
      const summary = await defaultCodeEvaluator.evaluate({
        language,
        code,
        functionName,
        testCases,
        includeHidden: true,
      });
      setEvaluation(summary);

      if (onSubmitSolution) {
        await onSubmitSolution({
          code,
          language,
          passedCount: summary.passedCount,
          totalCount: summary.totalCount,
          allPassed: summary.allPassed,
        });
      }

      setSubmittedNote(
        summary.allPassed
          ? `All ${summary.totalCount} test cases passed! Submission saved.`
          : `Saved submission (${summary.passedCount}/${summary.totalCount} cases passing). Review failing cases below.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${code.slice(0, start)}  ${code.slice(end)}`;
      setCode(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const lineCount = Math.max(8, code.split('\n').length);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <Badge variant="secondary" className="uppercase">
            {language}
          </Badge>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{visibleCases.length} sample</span>
          {hiddenCount > 0 ? <span>· {hiddenCount} hidden tests</span> : null}
        </div>
      </div>

      <div className="grid divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: Problem statement + examples */}
        <div className="space-y-4 p-5 lg:col-span-5">
          <div className="whitespace-pre-line text-sm leading-relaxed text-foreground">
            {promptMarkdown}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Sample Test Cases
            </p>
            {visibleCases.map((tc) => (
              <div
                key={tc.id}
                className="rounded-lg border border-border bg-muted/30 p-3 font-mono text-xs"
              >
                <p className="font-sans font-medium text-foreground">
                  {tc.name}
                </p>
                <p className="mt-1 text-muted-foreground">
                  <span className="text-foreground">Input:</span> {tc.inputJson}
                </p>
                <p className="text-muted-foreground">
                  <span className="text-foreground">Expected:</span>{' '}
                  {tc.expectedJson}
                </p>
              </div>
            ))}
          </div>

          {solutionHint ? (
            <div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowHint((v) => !v)}
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                {showHint ? 'Hide Hint' : 'Show Hint'}
              </Button>
              {showHint ? (
                <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground">
                  {solutionHint}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right: Code Editor + Test Output */}
        <div className="flex flex-col lg:col-span-7">
          <div className="flex items-center justify-between border-b border-border bg-zinc-950 px-3 py-2 text-xs text-zinc-400">
            <span className="font-mono">
              solution.{language === CodingLanguage.PYTHON ? 'py' : language === CodingLanguage.SQL ? 'sql' : 'js'} · fn {functionName}()
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
              onClick={() => {
                setCode(starterCode);
                setEvaluation(null);
                setSubmittedNote(null);
              }}
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </Button>
          </div>

          <div className="relative flex bg-zinc-950 font-mono text-xs text-zinc-100">
            <div
              aria-hidden="true"
              className="select-none border-r border-zinc-800 bg-zinc-900/70 px-3 py-3 text-right leading-6 text-zinc-500"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleKeyDown}
              spellCheck={false}
              rows={Math.max(10, lineCount)}
              aria-label="Solution code editor"
              className="w-full resize-y bg-transparent p-3 font-mono text-xs leading-6 text-zinc-100 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRunSample}
                disabled={running || submitting}
              >
                <Play className="h-3.5 w-3.5" />
                {running ? 'Running...' : 'Run Sample Tests'}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSubmit}
                disabled={running || submitting}
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Submitting...' : 'Submit Solution'}
              </Button>
            </div>
            {evaluation ? (
              <Badge
                variant={evaluation.allPassed ? 'default' : 'outline'}
                className={cn(
                  evaluation.allPassed
                    ? undefined
                    : 'border-destructive/50 text-destructive',
                )}
              >
                {evaluation.passedCount}/{evaluation.totalCount} Tests Passed
              </Badge>
            ) : null}
          </div>

          {submittedNote ? (
            <div className="border-t border-border bg-primary/10 px-4 py-2 text-xs font-medium text-foreground">
              {submittedNote}
            </div>
          ) : null}

          {evaluation ? (
            <div className="space-y-2 border-t border-border bg-background p-4">
              {evaluation.note ? (
                <p className="rounded border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                  {evaluation.note}
                </p>
              ) : null}
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Terminal className="h-3.5 w-3.5 text-primary" /> Test Runner Output
              </div>
              <div className="space-y-2">
                {evaluation.results.map((r) => (
                  <div
                    key={r.id}
                    className={cn(
                      'rounded-lg border p-3 text-xs',
                      r.passed
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : 'border-destructive/40 bg-destructive/5',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-foreground">
                        {r.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-destructive" />
                        )}
                        {r.name}
                        {r.isHidden ? (
                          <Badge variant="outline" className="text-[10px]">
                            <EyeOff className="mr-1 h-2.5 w-2.5" /> Hidden
                          </Badge>
                        ) : null}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {r.durationMs} ms
                      </span>
                    </div>

                    {!r.isHidden || !r.passed ? (
                      <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-muted-foreground">
                        {!r.isHidden ? (
                          <div>
                            Input: {r.inputDisplay} · Expected: {r.expectedDisplay}
                          </div>
                        ) : null}
                        <div>Output: {r.actualDisplay}</div>
                        {r.stdout.length > 0 ? (
                          <div className="mt-1 rounded bg-muted/60 px-2 py-1 text-foreground">
                            stdout: {r.stdout.join(' | ')}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
