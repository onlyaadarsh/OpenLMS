'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatStorageBytes, type VideoAssetSummary } from '@openlms/types';
import {
  getFileFingerprint,
  planVideoUploadBatch,
  type MultipartUploadProgress,
  uploadVideoMultipart,
} from './video-upload';

export type VideoUploadQueueStatus =
  | 'queued'
  | 'uploading'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'skipped';

export interface VideoUploadQueueItem {
  id: string;
  file: File;
  fingerprint: string;
  title: string;
  sizeBytes: number;
  status: VideoUploadQueueStatus;
  progress: MultipartUploadProgress | null;
  error?: string;
  createdVideo?: VideoAssetSummary;
}

export interface UseVideoUploadQueueOptions {
  tenantSlug: string;
  enforced: boolean;
  usedBytes: number;
  maxStorageBytes: number | null;
  maxConcurrentFiles?: number;
  onFileCompleted?: (video: VideoAssetSummary) => void;
  onUsageChanged?: () => void;
}

function makeQueueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `vidq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useVideoUploadQueue({
  tenantSlug,
  enforced,
  usedBytes,
  maxStorageBytes,
  maxConcurrentFiles = 2,
  onFileCompleted,
  onUsageChanged,
}: UseVideoUploadQueueOptions) {
  const [items, setItems] = useState<VideoUploadQueueItem[]>([]);

  const itemsRef = useRef<VideoUploadQueueItem[]>([]);
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const activeCountRef = useRef(0);
  const callbacksRef = useRef({ onFileCompleted, onUsageChanged });
  const quotaRef = useRef({ enforced, usedBytes, maxStorageBytes, tenantSlug });
  const unmountedRef = useRef(false);

  callbacksRef.current = { onFileCompleted, onUsageChanged };
  quotaRef.current = { enforced, usedBytes, maxStorageBytes, tenantSlug };

  const commitItems = useCallback(
    (updater: (prev: VideoUploadQueueItem[]) => VideoUploadQueueItem[]) => {
      const next = updater(itemsRef.current);
      itemsRef.current = next;
      if (!unmountedRef.current) {
        setItems(next);
      }
      return next;
    },
    [],
  );

  const pumpQueue = useCallback(() => {
    if (unmountedRef.current) return;

    while (activeCountRef.current < Math.max(1, maxConcurrentFiles)) {
      const nextItem = itemsRef.current.find((item) => item.status === 'queued');
      if (!nextItem) break;

      const controller = new AbortController();
      controllersRef.current.set(nextItem.id, controller);
      activeCountRef.current += 1;

      const remainingActiveOrQueued = itemsRef.current.filter(
        (item) => item.status === 'queued' || item.status === 'uploading',
      ).length;
      const partConcurrency = remainingActiveOrQueued > 1 ? 2 : 3;

      commitItems((prev) =>
        prev.map((item) =>
          item.id === nextItem.id
            ? {
                ...item,
                status: 'uploading',
                error: undefined,
                progress: {
                  loadedBytes: 0,
                  totalBytes: item.sizeBytes,
                  percent: 0,
                  uploadedParts: 0,
                  totalParts: 1,
                },
              }
            : item,
        ),
      );

      void uploadVideoMultipart({
        file: nextItem.file,
        title: nextItem.title,
        tenantSlug: quotaRef.current.tenantSlug,
        abortSignal: controller.signal,
        partConcurrency,
        onProgress: (progress) => {
          if (unmountedRef.current) return;
          commitItems((prev) =>
            prev.map((item) =>
              item.id === nextItem.id && item.status === 'uploading'
                ? { ...item, progress }
                : item,
            ),
          );
        },
      })
        .then((created) => {
          commitItems((prev) =>
            prev.map((item) =>
              item.id === nextItem.id
                ? {
                    ...item,
                    status: 'completed',
                    createdVideo: created,
                    error: undefined,
                    progress: {
                      loadedBytes: item.sizeBytes,
                      totalBytes: item.sizeBytes,
                      percent: 100,
                      uploadedParts: item.progress?.totalParts || 1,
                      totalParts: item.progress?.totalParts || 1,
                    },
                  }
                : item,
            ),
          );
          callbacksRef.current.onFileCompleted?.(created);
          callbacksRef.current.onUsageChanged?.();
        })
        .catch((err) => {
          const isAbort = err instanceof DOMException && err.name === 'AbortError';
          commitItems((prev) =>
            prev.map((item) =>
              item.id === nextItem.id
                ? {
                    ...item,
                    status: isAbort ? 'cancelled' : 'failed',
                    progress: null,
                    error: isAbort
                      ? 'Upload cancelled.'
                      : err instanceof Error
                        ? err.message
                        : 'Failed to upload video file.',
                  }
                : item,
            ),
          );
          callbacksRef.current.onUsageChanged?.();
        })
        .finally(() => {
          controllersRef.current.delete(nextItem.id);
          activeCountRef.current = Math.max(0, activeCountRef.current - 1);
          pumpQueue();
        });
    }
  }, [commitItems, maxConcurrentFiles]);

  const enqueueFiles = useCallback(
    (
      files: File[],
      options?: { singleTitleOverride?: string },
    ): { queuedCount: number; skippedCount: number } => {
      if (files.length === 0) {
        return { queuedCount: 0, skippedCount: 0 };
      }

      const activeItems = itemsRef.current.filter(
        (item) => item.status === 'queued' || item.status === 'uploading',
      );
      const reservedQueueBytes = activeItems.reduce(
        (sum, item) => sum + item.sizeBytes,
        0,
      );
      const existingFingerprints = activeItems.map((item) => item.fingerprint);

      const { accepted, skipped } = planVideoUploadBatch(files, {
        enforced: quotaRef.current.enforced,
        usedBytes: quotaRef.current.usedBytes,
        reservedQueueBytes,
        maxStorageBytes: quotaRef.current.maxStorageBytes,
        existingFingerprints,
        singleTitleOverride: options?.singleTitleOverride,
      });

      const nextEntries: VideoUploadQueueItem[] = [
        ...accepted.map((entry) => ({
          id: makeQueueId(),
          file: entry.file,
          fingerprint: entry.fingerprint,
          title: entry.title,
          sizeBytes: entry.file.size,
          status: 'queued' as const,
          progress: null,
        })),
        ...skipped.map((entry) => ({
          id: makeQueueId(),
          file: entry.file,
          fingerprint: entry.fingerprint,
          title: entry.title,
          sizeBytes: entry.file.size,
          status: 'skipped' as const,
          progress: null,
          error: entry.reason,
        })),
      ];

      commitItems((prev) => [...prev, ...nextEntries]);
      if (accepted.length > 0) {
        pumpQueue();
      }

      return {
        queuedCount: accepted.length,
        skippedCount: skipped.length,
      };
    },
    [commitItems, pumpQueue],
  );

  const cancelItem = useCallback(
    (id: string) => {
      const controller = controllersRef.current.get(id);
      if (controller) {
        controller.abort();
        return;
      }
      commitItems((prev) =>
        prev.map((item) =>
          item.id === id && item.status === 'queued'
            ? {
                ...item,
                status: 'cancelled',
                progress: null,
                error: 'Upload cancelled.',
              }
            : item,
        ),
      );
    },
    [commitItems],
  );

  const cancelAll = useCallback(() => {
    commitItems((prev) =>
      prev.map((item) =>
        item.status === 'queued'
          ? {
              ...item,
              status: 'cancelled',
              progress: null,
              error: 'Upload cancelled.',
            }
          : item,
      ),
    );
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
  }, [commitItems]);

  const retryItem = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (
        !target ||
        (target.status !== 'failed' && target.status !== 'cancelled')
      ) {
        return;
      }

      const activeItems = itemsRef.current.filter(
        (item) =>
          item.id !== id &&
          (item.status === 'queued' || item.status === 'uploading'),
      );
      const reservedQueueBytes = activeItems.reduce(
        (sum, item) => sum + item.sizeBytes,
        0,
      );
      const { enforced: isEnforced, usedBytes: used, maxStorageBytes: max } =
        quotaRef.current;

      if (
        isEnforced &&
        max !== null &&
        used + reservedQueueBytes + target.sizeBytes > max
      ) {
        const remaining = Math.max(0, max - used - reservedQueueBytes);
        commitItems((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  status: 'skipped',
                  error:
                    remaining === 0
                      ? `Storage full (file needs ${formatStorageBytes(target.sizeBytes)}).`
                      : `Exceeds remaining storage (${formatStorageBytes(remaining)} left; file is ${formatStorageBytes(target.sizeBytes)}).`,
                }
              : item,
          ),
        );
        return;
      }

      commitItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                fingerprint: getFileFingerprint(item.file),
                status: 'queued',
                progress: null,
                error: undefined,
              }
            : item,
        ),
      );
      pumpQueue();
    },
    [commitItems, pumpQueue],
  );

  const updateItemTitle = useCallback(
    (id: string, title: string) => {
      commitItems((prev) =>
        prev.map((item) =>
          item.id === id && item.status === 'queued'
            ? { ...item, title }
            : item,
        ),
      );
    },
    [commitItems],
  );

  const removeItem = useCallback(
    (id: string) => {
      if (controllersRef.current.has(id)) {
        controllersRef.current.get(id)?.abort();
      }
      commitItems((prev) => prev.filter((item) => item.id !== id));
    },
    [commitItems],
  );

  const clearFinished = useCallback(() => {
    commitItems((prev) =>
      prev.filter(
        (item) => item.status === 'queued' || item.status === 'uploading',
      ),
    );
  }, [commitItems]);

  const stats = useMemo(() => {
    let queuedCount = 0;
    let uploadingCount = 0;
    let completedCount = 0;
    let failedCount = 0;
    let cancelledCount = 0;
    let skippedCount = 0;
    let reservedBytes = 0;
    let batchTotalBytes = 0;
    let batchLoadedBytes = 0;

    for (const item of items) {
      if (item.status === 'queued') {
        queuedCount += 1;
        reservedBytes += item.sizeBytes;
        batchTotalBytes += item.sizeBytes;
      } else if (item.status === 'uploading') {
        uploadingCount += 1;
        reservedBytes += item.sizeBytes;
        batchTotalBytes += item.sizeBytes;
        batchLoadedBytes += Math.min(
          item.sizeBytes,
          item.progress?.loadedBytes || 0,
        );
      } else if (item.status === 'completed') {
        completedCount += 1;
        batchTotalBytes += item.sizeBytes;
        batchLoadedBytes += item.sizeBytes;
      } else if (item.status === 'failed') {
        failedCount += 1;
      } else if (item.status === 'cancelled') {
        cancelledCount += 1;
      } else if (item.status === 'skipped') {
        skippedCount += 1;
      }
    }

    const activeCount = queuedCount + uploadingCount;
    const finishedCount =
      completedCount + failedCount + cancelledCount + skippedCount;
    const batchPercent =
      batchTotalBytes > 0
        ? Math.min(100, Math.round((batchLoadedBytes / batchTotalBytes) * 100))
        : 0;

    return {
      queuedCount,
      uploadingCount,
      activeCount,
      completedCount,
      failedCount,
      cancelledCount,
      skippedCount,
      finishedCount,
      reservedBytes,
      batchTotalBytes,
      batchLoadedBytes,
      batchPercent,
    };
  }, [items]);

  // Warn before closing or refreshing while uploads are active
  useEffect(() => {
    if (stats.activeCount === 0) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [stats.activeCount]);

  // Abort in-flight uploads on unmount
  useEffect(() => {
    unmountedRef.current = false;
    const activeControllers = controllersRef.current;
    return () => {
      unmountedRef.current = true;
      for (const controller of activeControllers.values()) {
        controller.abort();
      }
      activeControllers.clear();
    };
  }, []);

  return {
    items,
    stats,
    enqueueFiles,
    cancelItem,
    cancelAll,
    retryItem,
    updateItemTitle,
    removeItem,
    clearFinished,
  };
}
