'use client';

import React from 'react';
import { History, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export interface ThemeHistoryEntry {
  _id: string;
  version: number;
  status: string;
  presetId?: string;
  publishedAt?: string;
  updatedAt?: string;
  branding?: { brandName?: string };
}

export function ThemeHistoryPanel({
  entries,
  onRollback,
  rollingBackVersion,
}: {
  entries: ThemeHistoryEntry[];
  onRollback: (version: number) => void;
  rollingBackVersion: number | null;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold text-foreground">
          Published &amp; Saved Snapshots
        </h3>
      </div>

      {entries.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No saved theme snapshots yet. Save or publish your draft to create a
          version history.
        </p>
      ) : (
        <div className="space-y-2">
          {entries.map((item) => (
            <div
              key={item._id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3.5 py-2.5"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">
                    v{item.version}
                  </span>
                  <Badge
                    variant={
                      item.status === 'published' ? 'default' : 'outline'
                    }
                  >
                    {item.status}
                  </Badge>
                  {item.presetId ? (
                    <span className="text-xs text-muted-foreground">
                      {item.presetId}
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {item.publishedAt
                    ? `Published ${new Date(item.publishedAt).toLocaleString()}`
                    : item.updatedAt
                      ? `Updated ${new Date(item.updatedAt).toLocaleString()}`
                      : ''}
                </p>
              </div>

              {item.status !== 'published' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={rollingBackVersion === item.version}
                  onClick={() => onRollback(item.version)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {rollingBackVersion === item.version
                    ? 'Restoring...'
                    : 'Restore'}
                </Button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
