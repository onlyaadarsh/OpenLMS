'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { VideoAssetSummary } from '@openlms/types';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { withBasePath } from '@/lib/client/tenant-client';
import {
  useVideoUploadQueue,
  type VideoUploadQueueItem,
} from '@/lib/client/use-video-upload-queue';
import { formatByteSize } from '@/lib/client/video-upload';

type FileCompletedListener = (video: VideoAssetSummary) => void;

export interface StudioVideoUsageState {
  enforced: boolean;
  videoStorageUsedBytes: number;
  videoStorageMaxBytes: number | null;
  videoStorageRemainingBytes: number | null;
  videoStorageLimitReached: boolean;
  planLabel: string | null;
  refreshUsage: () => Promise<void>;
}

export interface VideoUploadQueueContextValue {
  items: VideoUploadQueueItem[];
  stats: ReturnType<typeof useVideoUploadQueue>['stats'];
  enqueueFiles: ReturnType<typeof useVideoUploadQueue>['enqueueFiles'];
  cancelItem: ReturnType<typeof useVideoUploadQueue>['cancelItem'];
  cancelAll: ReturnType<typeof useVideoUploadQueue>['cancelAll'];
  retryItem: ReturnType<typeof useVideoUploadQueue>['retryItem'];
  updateItemTitle: ReturnType<typeof useVideoUploadQueue>['updateItemTitle'];
  removeItem: ReturnType<typeof useVideoUploadQueue>['removeItem'];
  clearFinished: ReturnType<typeof useVideoUploadQueue>['clearFinished'];
  videoUsage: StudioVideoUsageState;
  subscribeFileCompleted: (listener: FileCompletedListener) => () => void;
}

const VideoUploadQueueContext =
  createContext<VideoUploadQueueContextValue | null>(null);

export function useStudioVideoUploadQueue(): VideoUploadQueueContextValue {
  const ctx = useContext(VideoUploadQueueContext);
  if (!ctx) {
    throw new Error(
      'useStudioVideoUploadQueue must be used within VideoUploadQueueProvider',
    );
  }
  return ctx;
}

export function VideoUploadQueueProvider({
  tenantSlug,
  basePath,
  videoUsage,
  children,
}: {
  tenantSlug: string;
  basePath: string;
  videoUsage: StudioVideoUsageState;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const listenersRef = useRef<Set<FileCompletedListener>>(new Set());
  const refreshUsageRef = useRef(videoUsage.refreshUsage);
  refreshUsageRef.current = videoUsage.refreshUsage;

  const subscribeFileCompleted = useCallback(
    (listener: FileCompletedListener) => {
      listenersRef.current.add(listener);
      return () => {
        listenersRef.current.delete(listener);
      };
    },
    [],
  );

  const handleFileCompleted = useCallback((video: VideoAssetSummary) => {
    for (const listener of listenersRef.current) {
      listener(video);
    }
  }, []);

  const handleUsageChanged = useCallback(() => {
    void refreshUsageRef.current();
  }, []);

  const queue = useVideoUploadQueue({
    tenantSlug,
    enforced: videoUsage.enforced,
    usedBytes: videoUsage.videoStorageUsedBytes,
    maxStorageBytes: videoUsage.videoStorageMaxBytes,
    maxConcurrentFiles: 2,
    onFileCompleted: handleFileCompleted,
    onUsageChanged: handleUsageChanged,
  });

  const value = useMemo<VideoUploadQueueContextValue>(
    () => ({
      ...queue,
      videoUsage,
      subscribeFileCompleted,
    }),
    [queue, videoUsage, subscribeFileCompleted],
  );

  const videoLibraryPath = withBasePath(basePath, '/studio/programs/videos');
  const isOnVideoLibraryPage = pathname === videoLibraryPath;

  return (
    <VideoUploadQueueContext.Provider value={value}>
      {children}
      {queue.items.length > 0 && !isOnVideoLibraryPage ? (
        <FloatingVideoUploadTray
          items={queue.items}
          stats={queue.stats}
          videoLibraryPath={videoLibraryPath}
          onCancelItem={queue.cancelItem}
          onCancelAll={queue.cancelAll}
          onRetryItem={queue.retryItem}
          onClearFinished={queue.clearFinished}
        />
      ) : null}
    </VideoUploadQueueContext.Provider>
  );
}

function FloatingVideoUploadTray({
  items,
  stats,
  videoLibraryPath,
  onCancelItem,
  onCancelAll,
  onRetryItem,
  onClearFinished,
}: {
  items: VideoUploadQueueItem[];
  stats: ReturnType<typeof useVideoUploadQueue>['stats'];
  videoLibraryPath: string;
  onCancelItem: (id: string) => void;
  onCancelAll: () => void;
  onRetryItem: (id: string) => void;
  onClearFinished: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const isActive = stats.activeCount > 0;
  const hasIssues = stats.failedCount > 0 || stats.skippedCount > 0;
  const totalTracked = stats.completedCount + stats.activeCount;

  const heading = isActive
    ? `Uploading ${stats.completedCount} of ${totalTracked} (${stats.batchPercent}%)`
    : hasIssues
      ? `${stats.completedCount} uploaded · ${stats.failedCount + stats.skippedCount} need attention`
      : `${stats.completedCount} video${stats.completedCount === 1 ? '' : 's'} uploaded`;

  useEffect(() => {
    if (stats.failedCount > 0) {
      setExpanded(true);
    }
  }, [stats.failedCount]);

  return (
    <div
      className="fixed bottom-4 right-4 z-40 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {isActive ? (
            <Upload className="h-4 w-4 shrink-0 animate-pulse text-primary" />
          ) : hasIssues ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          )}
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">
              {heading}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {isActive
                ? `${stats.uploadingCount} active · ${stats.queuedCount} queued · keep tab open`
                : 'Background upload queue'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground"
            aria-label={expanded ? 'Collapse upload queue' : 'Expand upload queue'}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </Button>
          {!isActive ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              aria-label="Dismiss upload summary"
              onClick={onClearFinished}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {isActive && stats.batchTotalBytes > 0 ? (
        <div className="px-3.5 pb-2">
          <Progress value={stats.batchPercent} className="h-1.5" />
        </div>
      ) : null}

      {expanded ? (
        <div className="max-h-56 space-y-1.5 overflow-y-auto border-t border-border bg-muted/20 p-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-border bg-background px-2.5 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[11px] font-medium text-foreground">
                  {item.title}
                </p>
                <div className="flex shrink-0 items-center gap-1">
                  {item.status === 'uploading' && item.progress ? (
                    <span className="text-[10px] font-semibold tabular-nums text-primary">
                      {item.progress.percent}%
                    </span>
                  ) : item.status === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  ) : item.status === 'failed' || item.status === 'cancelled' ? (
                    <button
                      type="button"
                      onClick={() => onRetryItem(item.id)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry
                    </button>
                  ) : (
                    <span className="text-[10px] capitalize text-muted-foreground">
                      {item.status}
                    </span>
                  )}
                  {item.status === 'uploading' || item.status === 'queued' ? (
                    <button
                      type="button"
                      onClick={() => onCancelItem(item.id)}
                      aria-label={`Cancel ${item.title}`}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  ) : null}
                </div>
              </div>
              {item.status === 'uploading' && item.progress ? (
                <Progress value={item.progress.percent} className="mt-1.5 h-1" />
              ) : null}
              <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                {item.error || formatByteSize(item.sizeBytes)}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/30 px-3.5 py-2">
        <Link
          href={videoLibraryPath}
          className="text-[11px] font-semibold text-primary hover:underline"
        >
          View Queue →
        </Link>
        {isActive ? (
          <button
            type="button"
            onClick={onCancelAll}
            className="text-[11px] font-medium text-destructive hover:underline"
          >
            Cancel All
          </button>
        ) : (
          <button
            type="button"
            onClick={onClearFinished}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
