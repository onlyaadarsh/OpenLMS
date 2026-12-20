'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  Film,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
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
import { useTenantUsage } from '@/lib/client/tenant-usage';
import { useVideoProgressSync } from '@/lib/client/video-progress';
import {
  formatByteSize,
  formatDurationClock,
  getVideoStatusLabel,
  isVideoProcessingActive,
  isWithinVideoSizeLimit,
  type MultipartUploadProgress,
  uploadVideoMultipart,
} from '@/lib/client/video-upload';

export default function StudioVideoLibraryPage() {
  const { tenant } = useTenantContext();
  const planLabel = getPlanEntitlements(tenant.plan).label;
  const {
    videoLimitReached,
    maxVideoBytes,
    refreshUsage,
  } = useTenantUsage(tenant.slug);

  const [videos, setVideos] = useState<VideoAssetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadProgress, setUploadProgress] =
    useState<MultipartUploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewVideo, setPreviewVideo] = useState<VideoAssetSummary | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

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

  const handleUploadFile = async (file: File) => {
    setError(null);
    setStatusMessage(null);
    if (videoLimitReached) {
      setError(
        'Video library limit reached for your current plan. Upgrade on ClassRoot to upload more videos.',
      );
      return;
    }
    if (!isWithinVideoSizeLimit(file.size, maxVideoBytes)) {
      setError(
        `Your ${planLabel || 'current'} plan allows videos up to ${formatByteSize(maxVideoBytes)} each. Please compress this video, use an unlisted YouTube link, or upgrade your plan.`,
      );
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setUploadProgress({
      loadedBytes: 0,
      totalBytes: file.size,
      percent: 0,
      uploadedParts: 0,
      totalParts: 1,
    });

    try {
      const created = await uploadVideoMultipart({
        file,
        title: uploadTitle.trim() || undefined,
        tenantSlug: tenant.slug,
        abortSignal: controller.signal,
        onProgress: (p) => setUploadProgress(p),
      });
      setUploadTitle('');
      setStatusMessage(
        `Uploaded "${created.title}". Background worker has queued HLS transcoding.`,
      );
      setVideos((prev) => [created, ...prev]);
      void refreshUsage();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Video upload cancelled.');
      } else {
        setError(
          err instanceof Error ? err.message : 'Failed to upload video file.',
        );
      }
    } finally {
      abortRef.current = null;
      setUploadProgress(null);
    }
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

      {/* Upload Video Panel */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Upload Source Video</CardTitle>
          <CardDescription>
            {maxVideoBytes
              ? `Max ${formatByteSize(maxVideoBytes)} per video on ${planLabel || 'your plan'}.`
              : 'Choose a video to add it to your academy library.'}{' '}
            Unlimited YouTube links.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="videoUploadTitle">
                Video Title (optional — defaults to filename)
              </Label>
              <Input
                id="videoUploadTitle"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="e.g. Module 4: Pricing Strategies Walkthrough"
                disabled={Boolean(uploadProgress)}
              />
            </div>

            <div>
              <label
                className={`inline-flex h-9 w-full items-center justify-center gap-2 rounded-md px-4 text-sm font-medium ${
                  uploadProgress || videoLimitReached
                    ? 'cursor-not-allowed bg-muted text-muted-foreground opacity-60'
                    : 'cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90'
                }`}
              >
                <Upload className="h-4 w-4" />
                {uploadProgress
                  ? 'Uploading...'
                  : videoLimitReached
                    ? 'Video Limit Reached'
                    : 'Select Video File'}
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/*"
                  className="sr-only"
                  disabled={Boolean(uploadProgress) || videoLimitReached}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {uploadProgress ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">
                  Uploading chunks ({uploadProgress.uploadedParts}/
                  {uploadProgress.totalParts}) —{' '}
                  {formatByteSize(uploadProgress.loadedBytes)} /{' '}
                  {formatByteSize(uploadProgress.totalBytes)}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{uploadProgress.percent}%</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs text-destructive"
                    onClick={() => abortRef.current?.abort()}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
              <Progress value={uploadProgress.percent} className="h-2" />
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
                        <div className="max-w-sm space-y-1">
                          <div className="flex justify-between text-[11px] text-muted-foreground">
                            <span>{v.processingStage || 'Processing...'}</span>
                            <span>{v.progressPercent}%</span>
                          </div>
                          <Progress value={v.progressPercent} className="h-1.5" />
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
