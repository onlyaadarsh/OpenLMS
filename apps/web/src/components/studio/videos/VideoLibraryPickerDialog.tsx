'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Film,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { VideoProcessingStatus, type VideoAssetSummary } from '@openlms/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  buildTenantClientHeaders,
  extractApiErrorMessage,
} from '@/lib/client/tenant-client';
import {
  formatByteSize,
  formatDurationClock,
  getVideoStatusLabel,
  isVideoProcessingActive,
  type MultipartUploadProgress,
  uploadVideoMultipart,
} from '@/lib/client/video-upload';

interface VideoLibraryPickerDialogProps {
  open: boolean;
  tenantSlug: string;
  selectedVideoId?: string;
  onClose: () => void;
  onSelect: (video: VideoAssetSummary) => void;
}

export function VideoLibraryPickerDialog({
  open,
  tenantSlug,
  selectedVideoId,
  onClose,
  onSelect,
}: VideoLibraryPickerDialogProps) {
  const [videos, setVideos] = useState<VideoAssetSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<MultipartUploadProgress | null>(
    null,
  );

  const loadVideos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim()
        ? `?search=${encodeURIComponent(search.trim())}`
        : '';
      const res = await fetch(`/api/v1/videos${qs}`, {
        credentials: 'include',
        headers: buildTenantClientHeaders(tenantSlug),
      });
      const data = await res.json().catch(() => []);
      if (!res.ok) {
        setError(extractApiErrorMessage(data, 'Could not load video library.'));
        return;
      }
      setVideos(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, [search, tenantSlug]);

  useEffect(() => {
    if (!open) return;
    void loadVideos();
  }, [open, loadVideos]);

  useEffect(() => {
    if (!open) return;
    const hasActive = videos.some((v) => isVideoProcessingActive(v.status));
    if (!hasActive) return;
    const id = setInterval(() => void loadVideos(), 3000);
    return () => clearInterval(id);
  }, [open, videos, loadVideos]);

  if (!open) return null;

  const handleQuickUpload = async (file: File) => {
    setError(null);
    setUploading({
      loadedBytes: 0,
      totalBytes: file.size,
      percent: 0,
      uploadedParts: 0,
      totalParts: 1,
    });
    try {
      const created = await uploadVideoMultipart({
        file,
        tenantSlug,
        onProgress: (p) => setUploading(p),
      });
      setVideos((prev) => [created, ...prev]);
      onSelect(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to upload video file.',
      );
    } finally {
      setUploading(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Choose video from library"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <Film className="h-5 w-5 text-primary" />
            <div>
              <h2 className="font-heading text-base font-semibold text-foreground">
                Video Library
              </h2>
              <p className="text-xs text-muted-foreground">
                Select a processed HLS video or upload a new lecture video.
              </p>
            </div>
          </div>
          <Button type="button" size="icon" variant="ghost" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/20 px-5 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search videos..."
              className="pl-8"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? `Uploading ${uploading.percent}%` : 'Upload New Video'}
            <input
              type="file"
              accept="video/*"
              className="sr-only"
              disabled={Boolean(uploading)}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleQuickUpload(f);
              }}
            />
          </label>
        </div>

        {uploading ? (
          <div className="space-y-1 border-b border-border bg-primary/5 px-5 py-2.5">
            <div className="flex justify-between text-xs text-foreground">
              <span>Uploading video chunks directly to storage...</span>
              <span>
                {uploading.percent}% ({uploading.uploadedParts}/
                {uploading.totalParts} parts)
              </span>
            </div>
            <Progress value={uploading.percent} className="h-1.5" />
          </div>
        ) : null}

        {error ? (
          <div className="border-b border-destructive/30 bg-destructive/10 px-5 py-2.5 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-5">
          {loading && videos.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading videos...
            </div>
          ) : videos.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
              No videos uploaded yet. Upload your first MP4, MOV, or WebM video
              above to auto-transcode into adaptive HLS streams.
            </div>
          ) : (
            videos.map((v) => {
              const selected = selectedVideoId === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    onSelect(v);
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:bg-muted/40'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {v.posterUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.posterUrl}
                        alt={v.title}
                        className="h-12 w-20 shrink-0 rounded object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded bg-muted">
                        <Film className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {v.title}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {v.originalFileName} · {formatByteSize(v.sourceSizeBytes)}
                        {v.durationSeconds > 0
                          ? ` · ${formatDurationClock(v.durationSeconds)}`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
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
                      {isVideoProcessingActive(v.status)
                        ? ` (${v.progressPercent}%)`
                        : ''}
                    </Badge>
                    {selected ? (
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                    ) : null}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
