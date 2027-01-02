'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  CheckCircle2,
  Film,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatStorageBytes,
  getPlanEntitlements,
  VideoProcessingStatus,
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
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { HlsVideoPlayer } from '@/components/player/HlsVideoPlayer';
import { VideoPosterThumbnail } from '@/components/studio/videos/VideoPosterThumbnail';
import { StudioPageSkeleton } from '@/components/studio/StudioPageSkeleton';
import { useTenantContext } from '@/components/tenant/TenantContext';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
} from '@/lib/client/tenant-client';
import { getSaasPricingUrl } from '@/lib/client/tenant-usage';
import { useStudioVideoUploadQueue } from '@/components/studio/videos/VideoUploadQueueProvider';
import { type VideoUploadQueueStatus } from '@/lib/client/use-video-upload-queue';
import { useVideoProgressSync } from '@/lib/client/video-progress';
import {
  formatByteSize,
  formatDurationClock,
  formatVideoProcessingStage,
  getVideoStatusLabel,
  isVideoProcessingActive,
} from '@/lib/client/video-upload';

function getQueueStatusMeta(status: VideoUploadQueueStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'uploading':
      return {
        label: 'Uploading',
        className: 'border-primary/40 bg-primary/10 text-primary',
      };
    case 'queued':
      return {
        label: 'Queued',
        className: 'border-border bg-muted text-muted-foreground',
      };
    case 'completed':
      return {
        label: 'Uploaded',
        className:
          'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
      };
    case 'failed':
      return {
        label: 'Failed',
        className: 'border-destructive/40 bg-destructive/10 text-destructive',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        className: 'border-border bg-muted text-muted-foreground',
      };
    case 'skipped':
      return {
        label: 'Skipped',
        className:
          'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
  }
}

function extractDroppedFiles(dataTransfer: DataTransfer): {
  files: File[];
  ignoredFolders: number;
} {
  const files: File[] = [];
  let ignoredFolders = 0;

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (const item of Array.from(dataTransfer.items)) {
      if (item.kind !== 'file') continue;
      const entry =
        typeof item.webkitGetAsEntry === 'function'
          ? item.webkitGetAsEntry()
          : null;
      if (entry?.isDirectory) {
        ignoredFolders += 1;
        continue;
      }
      const file = item.getAsFile();
      if (file) {
        files.push(file);
      }
    }
    return { files, ignoredFolders };
  }

  for (const file of Array.from(dataTransfer.files || [])) {
    files.push(file);
  }
  return { files, ignoredFolders };
}

export default function StudioVideoLibraryPage() {
  const { tenant } = useTenantContext();
  const planLabel = getPlanEntitlements(tenant.plan).label;
  const uploadQueue = useStudioVideoUploadQueue();
  const {
    enforced,
    videoStorageUsedBytes,
    videoStorageMaxBytes,
    videoStorageLimitReached,
    planLabel: activePlanLabel,
    refreshUsage,
  } = uploadQueue.videoUsage;
  const effectivePlanLabel = activePlanLabel || planLabel;

  const [videos, setVideos] = useState<VideoAssetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewVideo, setPreviewVideo] = useState<VideoAssetSummary | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleVideoUploaded = useCallback((created: VideoAssetSummary) => {
    setVideos((prev) => {
      const idx = prev.findIndex((v) => v.id === created.id);
      if (idx === -1) {
        return [created, ...prev];
      }
      const existing = prev[idx];
      if (
        existing.status !== VideoProcessingStatus.PENDING_UPLOAD &&
        created.status === VideoProcessingStatus.PENDING_UPLOAD
      ) {
        return prev;
      }
      if (
        existing.status === VideoProcessingStatus.READY ||
        existing.status === VideoProcessingStatus.TRANSCODING ||
        existing.status === VideoProcessingStatus.PACKAGING ||
        existing.status === VideoProcessingStatus.VALIDATING
      ) {
        return prev;
      }
      const next = [...prev];
      next[idx] = created;
      return next;
    });
  }, []);

  useEffect(() => {
    return uploadQueue.subscribeFileCompleted(handleVideoUploaded);
  }, [uploadQueue, handleVideoUploaded]);

  const pendingUploadIdsKey = videos
    .filter((v) => v.status === VideoProcessingStatus.PENDING_UPLOAD)
    .map((v) => v.id)
    .sort()
    .join(',');

  // Reconcile any stale `pending_upload` rows returned by a list fetch that raced with upload completion
  useEffect(() => {
    if (!pendingUploadIdsKey) return;
    const completedById = new Map<string, VideoAssetSummary>();
    for (const item of uploadQueue.items) {
      if (item.status === 'completed' && item.createdVideo) {
        completedById.set(item.createdVideo.id, item.createdVideo);
      }
    }
    if (completedById.size === 0) return;

    setVideos((prev) => {
      let changed = false;
      const next = prev.map((video) => {
        if (video.status !== VideoProcessingStatus.PENDING_UPLOAD) {
          return video;
        }
        const completed = completedById.get(video.id);
        if (
          completed &&
          completed.status !== VideoProcessingStatus.PENDING_UPLOAD
        ) {
          changed = true;
          return completed;
        }
        return video;
      });
      return changed ? next : prev;
    });
  }, [uploadQueue.items, pendingUploadIdsKey]);

  const reservedQueueBytes = uploadQueue.stats.reservedBytes;
  const projectedUsedBytes = videoStorageUsedBytes + reservedQueueBytes;
  const projectedRemainingBytes =
    enforced && videoStorageMaxBytes !== null
      ? Math.max(0, videoStorageMaxBytes - projectedUsedBytes)
      : null;
  const storagePercent =
    videoStorageMaxBytes && videoStorageMaxBytes > 0
      ? Math.min(
          100,
          Math.round((videoStorageUsedBytes / videoStorageMaxBytes) * 100),
        )
      : 0;
  const projectedStoragePercent =
    videoStorageMaxBytes && videoStorageMaxBytes > 0
      ? Math.min(
          100,
          Math.round((projectedUsedBytes / videoStorageMaxBytes) * 100),
        )
      : 0;
  const storageFullWithQueue =
    enforced &&
    videoStorageMaxBytes !== null &&
    projectedUsedBytes >= videoStorageMaxBytes;
  const storageNearLimit =
    enforced &&
    videoStorageMaxBytes !== null &&
    projectedStoragePercent >= 80 &&
    !storageFullWithQueue;

  const loadVideos = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'all') params.set('status', statusFilter);
        if (search.trim()) params.set('search', search.trim());
        const qs = params.toString() ? `?${params.toString()}` : '';

        const res = await fetch(`/api/v1/videos${qs}`, {
          credentials: 'include',
          headers: buildTenantClientHeaders(tenant.slug),
        });
        const data = await res.json().catch(() => []);
        if (!res.ok) {
          setError(extractApiErrorMessage(data, 'Failed to fetch video library.'));
          return;
        }
        setVideos(Array.isArray(data) ? data : []);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [tenant.slug, statusFilter, search],
  );

  useEffect(() => {
    void loadVideos(false);
  }, [loadVideos]);

  // Keep active transcoding progress synced via SSE (with visibility-aware fallback)
  useVideoProgressSync({
    tenantSlug: tenant.slug,
    videos,
    setVideos,
  });

  const handleEnqueueFiles = (files: File[], ignoredFolders = 0) => {
    setError(null);
    setStatusMessage(null);

    if (files.length === 0) {
      if (ignoredFolders > 0) {
        setError(
          'Folders cannot be uploaded directly. Please select or drop video files inside them.',
        );
      }
      return;
    }

    const singleTitleOverride =
      files.length === 1 ? uploadTitle.trim() : undefined;
    const { queuedCount, skippedCount } = uploadQueue.enqueueFiles(files, {
      singleTitleOverride,
    });

    if (singleTitleOverride && queuedCount > 0) {
      setUploadTitle('');
    }

    const notes: string[] = [];
    if (queuedCount > 0) {
      notes.push(
        `Queued ${queuedCount} video${queuedCount === 1 ? '' : 's'} for upload.`,
      );
    }
    if (skippedCount > 0) {
      notes.push(
        `${skippedCount} file${skippedCount === 1 ? '' : 's'} skipped (see details in the upload queue below).`,
      );
    }
    if (ignoredFolders > 0) {
      notes.push(
        `${ignoredFolders} folder${ignoredFolders === 1 ? '' : 's'} ignored.`,
      );
    }

    if (queuedCount > 0) {
      setStatusMessage(notes.join(' '));
    } else if (notes.length > 0) {
      setError(notes.join(' '));
    }
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    if (event.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = storageFullWithQueue ? 'none' : 'copy';
    if (!isDragging && event.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const { files, ignoredFolders } = extractDroppedFiles(event.dataTransfer);
    handleEnqueueFiles(files, ignoredFolders);
  };

  const handleRetry = async (videoId: string) => {
    setError(null);
    setBusyId(videoId);
    try {
      const res = await fetch(`/api/v1/videos/${videoId}/retry`, {
        method: 'POST',
        credentials: 'include',
        headers: buildTenantClientHeaders(tenant.slug),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(extractApiErrorMessage(data, 'Could not re-queue video.'));
        return;
      }
      setStatusMessage('Video re-queued for adaptive HLS transcoding.');
      await loadVideos(true);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (videoId: string, force = false) => {
    setError(null);
    setBusyId(videoId);
    try {
      const res = await fetch(
        `/api/v1/videos/${videoId}${force ? '?force=true' : ''}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: buildTenantClientHeaders(tenant.slug),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && !force) {
        const msg = extractApiErrorMessage(
          data,
          'This video is attached to course lessons.',
        );
        if (window.confirm(`${msg}\n\nDelete this video anyway?`)) {
          await handleDelete(videoId, true);
        }
        return;
      }
      if (!res.ok) {
        setError(extractApiErrorMessage(data, 'Failed to delete video.'));
        return;
      }
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      setStatusMessage('Video deleted from library.');
      void refreshUsage();
    } finally {
      setBusyId(null);
    }
  };

  const handleCaptionUpload = async (videoId: string, file: File) => {
    setError(null);
    setBusyId(videoId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(
        `/api/v1/videos/${videoId}/captions?language=en&label=English`,
        {
          method: 'POST',
          credentials: 'include',
          headers: buildTenantClientHeaders(tenant.slug),
          body: formData,
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(extractApiErrorMessage(data, 'Failed to attach WebVTT captions.'));
        return;
      }
      setStatusMessage(`Attached subtitle track "${file.name}".`);
      await loadVideos(true);
    } finally {
      setBusyId(null);
    }
  };

  if (loading && videos.length === 0) {
    return <StudioPageSkeleton variant="table" />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-border pb-4">
        <div className="flex items-center gap-2">
          <Film className="h-5 w-5 text-primary" />
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Video Library
          </h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Add videos to your academy library or use an unlisted YouTube link.
        </p>
      </div>

      {statusMessage ? (
        <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm text-foreground">
          {statusMessage}
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Upload Video Panel (Drag & Drop + Multi-File Queue) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">Upload Source Videos</CardTitle>
              <CardDescription>
                {enforced && videoStorageMaxBytes !== null
                  ? `${formatStorageBytes(videoStorageMaxBytes)} total video storage on ${effectivePlanLabel || 'your plan'}. Upload multiple videos at once in any mix of sizes.`
                  : 'Drag and drop or select multiple videos to add them to your academy library.'}{' '}
                Unlimited YouTube links.
              </CardDescription>
            </div>
            {enforced &&
            (videoStorageLimitReached ||
              storageFullWithQueue ||
              storageNearLimit) ? (
              <a
                href={getSaasPricingUrl(tenant.tenantId)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 shrink-0 items-center rounded-md border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
              >
                Upgrade Storage
              </a>
            ) : null}
          </div>
          {enforced && videoStorageMaxBytes !== null ? (
            <div className="mt-3 space-y-1.5 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">
                  {formatStorageBytes(videoStorageUsedBytes)} /{' '}
                  {formatStorageBytes(videoStorageMaxBytes)} used
                  {reservedQueueBytes > 0 ? (
                    <span className="ml-1.5 font-normal text-muted-foreground">
                      (+ {formatStorageBytes(reservedQueueBytes)} queued)
                    </span>
                  ) : null}
                </span>
                <span
                  className={
                    storageFullWithQueue
                      ? 'font-semibold text-destructive'
                      : storageNearLimit
                        ? 'font-semibold text-amber-600 dark:text-amber-400'
                        : 'text-muted-foreground'
                  }
                >
                  {storageFullWithQueue
                    ? 'Storage full'
                    : `${formatStorageBytes(projectedRemainingBytes ?? 0)} remaining`}
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted">
                {reservedQueueBytes > 0 ? (
                  <div
                    className="h-full bg-primary/35 transition-all"
                    style={{ width: `${projectedStoragePercent}%` }}
                  />
                ) : null}
                <div
                  className={`absolute inset-y-0 left-0 transition-all ${
                    videoStorageLimitReached
                      ? 'bg-destructive'
                      : storageNearLimit
                        ? 'bg-amber-500'
                        : 'bg-primary'
                  }`}
                  style={{ width: `${storagePercent}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              {formatStorageBytes(videoStorageUsedBytes)} used
              {reservedQueueBytes > 0
                ? ` (+ ${formatStorageBytes(reservedQueueBytes)} queued)`
                : ''}{' '}
              · Unlimited video storage
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="videoUploadTitle">
              Video Title (optional — used for single-file uploads)
            </Label>
            <Input
              id="videoUploadTitle"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="e.g. Module 4: Pricing Strategies Walkthrough"
            />
            <p className="text-[11px] text-muted-foreground">
              When uploading multiple videos, titles default to filenames and
              can be edited while queued.
            </p>
          </div>

          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => {
              if (!storageFullWithQueue) {
                fileInputRef.current?.click();
              }
            }}
            onKeyDown={(e) => {
              if (
                !storageFullWithQueue &&
                (e.key === 'Enter' || e.key === ' ')
              ) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={storageFullWithQueue ? -1 : 0}
            aria-disabled={storageFullWithQueue}
            aria-label="Upload video files by dragging and dropping or clicking to browse"
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
              storageFullWithQueue
                ? 'cursor-not-allowed border-border bg-muted/30 opacity-70'
                : isDragging
                  ? 'cursor-copy border-primary bg-primary/10'
                  : 'cursor-pointer border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40'
            }`}
          >
            <div
              className={`mb-3 flex h-11 w-11 items-center justify-center rounded-full ${
                isDragging
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-primary/10 text-primary'
              }`}
            >
              <Upload className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              {storageFullWithQueue
                ? 'Storage full — free up space or upgrade to upload more'
                : isDragging
                  ? 'Drop videos here to queue upload'
                  : 'Drag & drop videos here, or click to browse'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              MP4, MOV, WebM, M4V, or MKV · Select multiple files (uploads 2 at
              a time)
            </p>
            <Button
              type="button"
              size="sm"
              className="mt-4"
              disabled={storageFullWithQueue}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              {storageFullWithQueue
                ? 'Storage Full'
                : uploadQueue.stats.activeCount > 0
                  ? 'Add More Videos'
                  : 'Select Videos'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-m4v,video/*"
              className="sr-only"
              disabled={storageFullWithQueue}
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                if (selected.length > 0) {
                  handleEnqueueFiles(selected);
                }
                e.target.value = '';
              }}
            />
          </div>

          {uploadQueue.items.length > 0 ? (
            <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    Upload Queue ({uploadQueue.stats.completedCount} of{' '}
                    {uploadQueue.stats.completedCount +
                      uploadQueue.stats.activeCount}{' '}
                    uploaded)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {uploadQueue.stats.uploadingCount} uploading ·{' '}
                    {uploadQueue.stats.queuedCount} queued
                    {uploadQueue.stats.failedCount > 0
                      ? ` · ${uploadQueue.stats.failedCount} failed`
                      : ''}
                    {uploadQueue.stats.skippedCount > 0
                      ? ` · ${uploadQueue.stats.skippedCount} skipped`
                      : ''}
                    {uploadQueue.stats.batchTotalBytes > 0
                      ? ` · ${formatByteSize(uploadQueue.stats.batchLoadedBytes)} / ${formatByteSize(uploadQueue.stats.batchTotalBytes)}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {uploadQueue.stats.activeCount > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs text-destructive"
                      onClick={() => uploadQueue.cancelAll()}
                    >
                      Cancel All
                    </Button>
                  ) : null}
                  {uploadQueue.stats.finishedCount > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => uploadQueue.clearFinished()}
                    >
                      Clear Finished
                    </Button>
                  ) : null}
                </div>
              </div>

              {uploadQueue.stats.batchTotalBytes > 0 ? (
                <Progress
                  value={uploadQueue.stats.batchPercent}
                  className="h-2"
                />
              ) : null}

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {uploadQueue.items.map((item) => {
                  const statusMeta = getQueueStatusMeta(item.status);
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-border bg-background p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {item.status === 'queued' ? (
                              <Input
                                value={item.title}
                                onChange={(e) =>
                                  uploadQueue.updateItemTitle(
                                    item.id,
                                    e.target.value,
                                  )
                                }
                                aria-label={`Title for ${item.file.name}`}
                                className="h-7 max-w-xs text-xs font-medium"
                              />
                            ) : (
                              <span className="inline-flex items-center gap-1.5 truncate text-xs font-semibold text-foreground">
                                {item.status === 'completed' ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                ) : null}
                                <span className="truncate">{item.title}</span>
                              </span>
                            )}
                            <Badge
                              variant="outline"
                              className={`text-[10px] ${statusMeta.className}`}
                            >
                              {item.status === 'uploading' && item.progress
                                ? `Uploading ${item.progress.percent}%`
                                : statusMeta.label}
                            </Badge>
                          </div>

                          <p className="truncate text-[11px] text-muted-foreground">
                            {item.file.name} · {formatByteSize(item.sizeBytes)}
                            {item.status === 'uploading' && item.progress
                              ? ` · Chunk ${item.progress.uploadedParts}/${item.progress.totalParts}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {item.status === 'failed' ||
                          item.status === 'cancelled' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              onClick={() => uploadQueue.retryItem(item.id)}
                            >
                              <RotateCcw className="mr-1 h-3 w-3" />
                              Retry
                            </Button>
                          ) : null}
                          {item.status === 'uploading' ||
                          item.status === 'queued' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs text-destructive"
                              onClick={() => uploadQueue.cancelItem(item.id)}
                            >
                              Cancel
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              aria-label={`Remove ${item.file.name} from queue`}
                              onClick={() => uploadQueue.removeItem(item.id)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>

                      {item.status === 'uploading' && item.progress ? (
                        <Progress
                          value={item.progress.percent}
                          className="mt-2 h-1.5"
                        />
                      ) : null}

                      {item.error ? (
                        <p
                          className={`mt-1.5 text-[11px] ${
                            item.status === 'skipped'
                              ? 'text-amber-700 dark:text-amber-300'
                              : item.status === 'failed'
                                ? 'text-destructive'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {item.error}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Filter & Asset List */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">
              Uploaded Videos ({videos.length})
            </CardTitle>
            <CardDescription>
              Pick any ready video inside Course Editor sections or lessons.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title..."
                className="pl-8"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value={VideoProcessingStatus.READY}>
                  Ready (HLS)
                </SelectItem>
                <SelectItem value={VideoProcessingStatus.TRANSCODING}>
                  Transcoding
                </SelectItem>
                <SelectItem value={VideoProcessingStatus.QUEUED}>
                  Queued
                </SelectItem>
                <SelectItem value={VideoProcessingStatus.FAILED}>
                  Failed
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {videos.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              No videos match your filter yet. Upload a video above to start
              automatic adaptive HLS processing.
            </p>
          ) : (
            videos.map((v) => {
              const active = isVideoProcessingActive(v.status);
              return (
                <div
                  key={v.id}
                  className="flex flex-col gap-4 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <VideoPosterThumbnail
                      posterUrl={v.posterUrl}
                      title={v.title}
                      active={active}
                    />

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground">
                          {v.title}
                        </h3>
                        <Badge
                          variant={
                            v.status === VideoProcessingStatus.READY
                              ? 'default'
                              : v.status === VideoProcessingStatus.FAILED
                                ? 'outline'
                                : 'secondary'
                          }
                          className={
                            v.status === VideoProcessingStatus.FAILED
                              ? 'border-destructive/40 bg-destructive/10 text-[10px] text-destructive'
                              : 'text-[10px]'
                          }
                        >
                          {getVideoStatusLabel(v.status)}
                        </Badge>
                      </div>

                      <p className="truncate text-xs text-muted-foreground">
                        {v.originalFileName} · {formatByteSize(v.sourceSizeBytes)}
                        {v.durationSeconds > 0
                          ? ` · ${formatDurationClock(v.durationSeconds)}`
                          : ''}
                        {v.width && v.height ? ` · ${v.width}×${v.height}` : ''}
                      </p>

                      {active ? (
                        <div className="w-full max-w-md space-y-1.5 pt-0.5">
                          <div className="flex items-center justify-between gap-4 text-[11px] text-muted-foreground">
                            <span className="min-w-0 truncate">
                              {formatVideoProcessingStage(
                                v.status,
                                v.processingStage,
                              )}
                            </span>
                            {v.status !== VideoProcessingStatus.QUEUED ? (
                              <span className="shrink-0 font-medium tabular-nums text-foreground">
                                {v.progressPercent}%
                              </span>
                            ) : null}
                          </div>
                          <Progress
                            value={
                              v.status === VideoProcessingStatus.QUEUED
                                ? Math.max(4, v.progressPercent)
                                : v.progressPercent
                            }
                            className={`h-1.5 ${
                              v.status === VideoProcessingStatus.QUEUED
                                ? '[&>div]:animate-pulse'
                                : ''
                            }`}
                          />
                        </div>
                      ) : null}

                      {v.status === VideoProcessingStatus.FAILED &&
                      v.errorMessage ? (
                        <p className="text-xs text-destructive">
                          {v.errorMessage}
                        </p>
                      ) : null}

                      {v.renditions.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {v.renditions.map((r) => (
                            <Badge
                              key={r.name}
                              variant="outline"
                              className="text-[10px]"
                            >
                              {r.name}
                            </Badge>
                          ))}
                          {v.captions.length > 0 ? (
                            <Badge variant="outline" className="text-[10px]">
                              {v.captions.length} caption(s)
                            </Badge>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    {v.status === VideoProcessingStatus.READY &&
                    v.hlsStreamUrl ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewVideo(v)}
                      >
                        <Play className="mr-1 h-3.5 w-3.5" /> Preview HLS
                      </Button>
                    ) : null}

                    <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-input bg-background px-2.5 text-xs font-medium hover:bg-muted">
                      <Captions className="h-3.5 w-3.5" />
                      <span>.VTT</span>
                      <input
                        type="file"
                        accept=".vtt,text/vtt"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleCaptionUpload(v.id, f);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {v.status === VideoProcessingStatus.FAILED ||
                    (v.status === VideoProcessingStatus.QUEUED &&
                      v.processingStage?.includes('REDIS_URL')) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === v.id}
                        onClick={() => handleRetry(v.id)}
                      >
                        <RefreshCw className="mr-1 h-3.5 w-3.5" />
                        {v.status === VideoProcessingStatus.FAILED
                          ? 'Retry'
                          : 'Queue Now'}
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busyId === v.id}
                      aria-label="Delete video"
                      onClick={() => handleDelete(v.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* HLS Preview Modal */}
      {previewVideo ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Preview adaptive HLS stream"
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-foreground">
                  {previewVideo.title}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Adaptive HLS Preview ({previewVideo.renditions.map((r) => r.name).join(', ')})
                </p>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={() => setPreviewVideo(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="p-4">
              <HlsVideoPlayer
                hlsUrl={previewVideo.hlsStreamUrl}
                posterUrl={previewVideo.posterUrl}
                captions={previewVideo.captions}
                title={previewVideo.title}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
