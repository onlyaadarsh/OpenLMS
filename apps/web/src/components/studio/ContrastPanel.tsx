'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { ThemeConfig } from '@openlms/types';
import { autoFixThemeContrast, validateThemeContrast } from '@openlms/theme';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function ContrastPanel({
  theme,
  onChange,
}: {
  theme: ThemeConfig;
  onChange: (nextTheme: ThemeConfig) => void;
}) {
  const result = validateThemeContrast(theme);
  const failures = result.issues.filter((issue) => !issue.passed);

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {result.valid ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          )}
          <span className="text-sm font-semibold text-foreground">
            WCAG 2.1 AA Contrast Check
          </span>
          <Badge variant={result.valid ? 'secondary' : 'outline'}>
            {result.valid
              ? 'All 16 Pairs Passing'
              : `${failures.length} Failing`}
          </Badge>
        </div>

        {!result.valid ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onChange(autoFixThemeContrast(theme))}
          >
            <Sparkles className="h-3.5 w-3.5" /> Auto-Fix Contrast
          </Button>
        ) : null}
      </div>

      {!result.valid ? (
        <ul className="space-y-1.5 text-xs text-muted-foreground">
          {failures.map((issue) => (
            <li
              key={`${issue.mode}-${issue.pair}`}
              className="flex items-center justify-between rounded border border-border bg-background px-2.5 py-1.5"
            >
              <span>
                <strong className="uppercase text-foreground">{issue.mode}</strong>{' '}
                · {issue.pair}
              </span>
              <span className="font-mono text-destructive">
                {issue.ratio}:1 (needs {issue.requiredRatio}:1)
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          Every light and dark foreground/background pair satisfies the 4.5:1
          contrast threshold for readable text.
        </p>
      )}
    </div>
  );
}
