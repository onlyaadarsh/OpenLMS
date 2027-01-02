'use client';

import { useEffect, useRef } from 'react';
import {
  VideoProcessingStatus,
  type VideoAssetSummary,
  type VideoTranscodeLiveProgress,
} from '@openlms/types';
import { buildTenantClientHeaders } from './tenant-client';
import { isVideoProcessingActive } from './video-upload';

const FALLBACK_BACKOFF_MS = [4_000, 6_000, 10_000] as const;

export function nextProgressPollDelayMs(attempt: number): number {
  const idx = Math.max(0, Math.min(attempt, FALLBACK_BACKOFF_MS.length - 1));
  return FALLBACK_BACKOFF_MS[idx];
}

export function createSseEventParser(
  onEvent: (eventName: string, data: string) => void,
) {
  let buffer = '';

  const dispatchFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim() || 'message';
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trimStart());
      }
    }

    if (dataLines.length > 0) {
      onEvent(eventName, dataLines.join('\n'));
    }
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary);
        const match = buffer.slice(boundary).match(/^\r?\n\r?\n/);
        buffer = buffer.slice(boundary + (match ? match[0].length : 2));
        dispatchFrame(frame);
        boundary = buffer.search(/\r?\n\r?\n/);
      }
    },
    flush() {
      if (buffer.trim()) {
        dispatchFrame(buffer);
      }
      buffer = '';
    },
  };
}

export function mergeVideoProgressSnapshot(
  videos: VideoAssetSummary[],
  incoming: VideoTranscodeLiveProgress | VideoTranscodeLiveProgress[],
): {
  nextVideos: VideoAssetSummary[];
  changed: boolean;
  newlyReadyIds: string[];
} {
  const updates = Array.isArray(incoming) ? incoming : [incoming];
  if (updates.length === 0 || videos.length === 0) {
    return { nextVideos: videos, changed: false, newlyReadyIds: [] };
  }

  const byId = new Map<string, VideoTranscodeLiveProgress>();
  for (const item of updates) {
    if (item && item.videoId) {
      byId.set(item.videoId, item);
    }
  }

  let changed = false;
  const newlyReadyIds: string[] = [];

  const nextVideos = videos.map((video) => {
    const live = byId.get(video.id);
    if (!live) return video;
    if (live.processingVersion !== video.processingVersion) return video;

    const nextProgress = Number(live.progressPercent ?? video.progressPercent);
    const sameState =
      video.status === live.status &&
      video.progressPercent === nextProgress &&
      video.processingStage === live.processingStage &&
      video.errorMessage === live.errorMessage;

    if (sameState) return video;

    changed = true;
    if (
      video.status !== VideoProcessingStatus.READY &&
      live.status === VideoProcessingStatus.READY
    ) {
      newlyReadyIds.push(video.id);
    }

    return {
      ...video,
      status: live.status,
      progressPercent: nextProgress,
      processingStage: live.processingStage ?? video.processingStage,
      durationSeconds: live.durationSeconds ?? video.durationSeconds,
      width: live.width ?? video.width,
      height: live.height ?? video.height,
      fps: live.fps ?? video.fps,
      hasAudio: live.hasAudio ?? video.hasAudio,
      errorMessage: live.errorMessage,
      updatedAt: live.updatedAt ?? video.updatedAt,
    };
  });

  return {
    nextVideos: changed ? nextVideos : videos,
    changed,
    newlyReadyIds,
  };
}

export interface UseVideoProgressSyncParams {
  enabled?: boolean;
  tenantSlug: string;
  videos: VideoAssetSummary[];
  setVideos: React.Dispatch<React.SetStateAction<VideoAssetSummary[]>>;
}

/**
 * Keeps active background transcode progress synced via a single authenticated SSE
 * stream (backed by Redis Pub/Sub) with a visibility-aware targeted /progress fallback.
 * Never re-fetches the full video list or re-signs existing poster URLs on every tick.
 */
export function useVideoProgressSync({
  enabled = true,
  tenantSlug,
  videos,
  setVideos,
}: UseVideoProgressSyncParams): void {
  const activeIdsKey = videos
    .filter((v) => isVideoProcessingActive(v.status))
    .map((v) => v.id)
    .sort()
    .join(',');

  const setVideosRef = useRef(setVideos);
  setVideosRef.current = setVideos;

  const videosRef = useRef(videos);
  videosRef.current = videos;

  const mountedRef = useRef(true);
  const refreshingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    const refreshingIds = refreshingIdsRef.current;
    return () => {
      mountedRef.current = false;
      refreshingIds.clear();
    };
  }, []);

  useEffect(() => {
    if (!enabled || !activeIdsKey) return;

    const idsQuery = encodeURIComponent(activeIdsKey);
    const headers = buildTenantClientHeaders(tenantSlug);
    let cancelled = false;
    let streamController: AbortController | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackInFlight = false;
    let fallbackAttempt = 0;

    const clearTimers = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const refreshReadyVideo = async (videoId: string, attempt = 0) => {
      if (!mountedRef.current) return;
      if (attempt === 0) {
        if (refreshingIdsRef.current.has(videoId)) return;
        refreshingIdsRef.current.add(videoId);
      }

      try {
        const res = await fetch(
          `/api/v1/videos/${encodeURIComponent(videoId)}`,
          {
            credentials: 'include',
            headers,
            cache: 'no-store',
          },
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const fresh = (await res.json()) as VideoAssetSummary;
        if (!mountedRef.current) return;
        setVideosRef.current((prev) =>
          prev.map((item) => (item.id === fresh.id ? fresh : item)),
        );
        refreshingIdsRef.current.delete(videoId);
      } catch {
        if (attempt < 1 && mountedRef.current) {
          setTimeout(() => {
            void refreshReadyVideo(videoId, attempt + 1);
          }, 1500);
          return;
        }
        refreshingIdsRef.current.delete(videoId);
      }
    };

    const applySnapshots = (
      payload: VideoTranscodeLiveProgress | VideoTranscodeLiveProgress[],
    ) => {
      const { nextVideos, changed, newlyReadyIds } = mergeVideoProgressSnapshot(
        videosRef.current,
        payload,
      );
      if (changed) {
        videosRef.current = nextVideos;
        setVideosRef.current((prev) => {
          const merged = mergeVideoProgressSnapshot(prev, payload);
          return merged.changed ? merged.nextVideos : prev;
        });
      }
      // Run outside React's updater queue and keep alive across activeIdsKey teardown
      for (const id of newlyReadyIds) {
        void refreshReadyVideo(id);
      }
    };

    const scheduleFallbackPoll = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const delay = nextProgressPollDelayMs(fallbackAttempt);
      fallbackAttempt += 1;
      fallbackTimer = setTimeout(async () => {
        if (cancelled || document.visibilityState === 'hidden') return;
        if (!fallbackInFlight) {
          fallbackInFlight = true;
          try {
            const res = await fetch(`/api/v1/videos/progress?ids=${idsQuery}`, {
              credentials: 'include',
              headers,
            });
            if (res.ok && !cancelled) {
              const items =
                (await res.json()) as VideoTranscodeLiveProgress[];
              applySnapshots(items);
            }
          } catch {
            // retry on next bounded backoff tick
          } finally {
            fallbackInFlight = false;
          }
        }
        scheduleFallbackPoll();
      }, delay);
    };

    const connectStream = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      streamController?.abort();
      const controller = new AbortController();
      streamController = controller;

      try {
        const res = await fetch(
          `/api/v1/videos/progress/stream?ids=${idsQuery}`,
          {
            credentials: 'include',
            headers: {
              ...headers,
              Accept: 'text/event-stream',
            },
            signal: controller.signal,
          },
        );

        if (!res.ok || !res.body) {
          scheduleFallbackPoll();
          return;
        }

        fallbackAttempt = 0;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = createSseEventParser((eventName, data) => {
          if (eventName !== 'snapshot' && eventName !== 'progress') return;
          try {
            const parsed = JSON.parse(data) as
              | VideoTranscodeLiveProgress
              | VideoTranscodeLiveProgress[];
            applySnapshots(parsed);
          } catch {
            // ignore malformed JSON event
          }
        });

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          parser.push(decoder.decode(value, { stream: true }));
        }
        parser.flush();

        // Stream closed cleanly (e.g. proxy timeout); reconnect gently if still needed
        if (!cancelled && document.visibilityState === 'visible') {
          reconnectTimer = setTimeout(() => {
            void connectStream();
          }, 1500);
        }
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        scheduleFallbackPoll();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        streamController?.abort();
        clearTimers();
      } else if (!cancelled) {
        clearTimers();
        void connectStream();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    void connectStream();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      streamController?.abort();
      clearTimers();
    };
  }, [enabled, tenantSlug, activeIdsKey]);
}
