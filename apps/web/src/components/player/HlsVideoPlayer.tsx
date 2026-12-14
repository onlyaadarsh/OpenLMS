'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Video, VideoPlayer, VideoSkin, usePlayer } from '@videojs/react/video';
import {
  HlsJsVideo,
  type HlsEngineConfig,
  type HlsJsAdapter,
  type HlsSource,
} from '@videojs/react/media/hlsjs-video';
import { Hls } from '@videojs/hlsjs-video';
import { PlayCircle, RotateCcw } from 'lucide-react';
import type { VideoCaptionTrack } from '@openlms/types';
import { Button } from '@/components/ui/button';

export interface HlsVideoPlayerProps {
  hlsUrl?: string;
  fallbackUrl?: string;
  posterUrl?: string;
  captions?: VideoCaptionTrack[];
  title?: string;
  initialPositionSeconds?: number;
  onProgressPosition?: (positionSeconds: number, durationSeconds: number) => void;
  onEnded?: () => void;
  onRefreshStreamUrl?: () => Promise<string | null>;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

const HLS_ENGINE_CONFIG: HlsEngineConfig = {
  hlsJs: {
    enableWorker: true,
    lowLatencyMode: false,
    backBufferLength: 60,
    maxBufferLength: 30,
  },
};

function VideoPlayerErrorBridge({
  suppressNativeDialog,
  dismissErrorRef,
}: {
  suppressNativeDialog: boolean;
  dismissErrorRef: React.MutableRefObject<(() => void) | null>;
}) {
  const error = usePlayer((state) => state.error);
  const dismissError = usePlayer((state) => state.dismissError);

  useEffect(() => {
    dismissErrorRef.current = dismissError;
    return () => {
      dismissErrorRef.current = null;
    };
  }, [dismissError, dismissErrorRef]);

  useEffect(() => {
    if (suppressNativeDialog && error) {
      dismissError();
    }
  }, [dismissError, error, suppressNativeDialog]);

  return null;
}

export function HlsVideoPlayer({
  hlsUrl,
  fallbackUrl,
  posterUrl,
  captions = [],
  title,
  initialPositionSeconds = 0,
  onProgressPosition,
  onEnded,
  onRefreshStreamUrl,
}: HlsVideoPlayerProps) {
  const hlsMediaRef = useRef<HlsJsAdapter | null>(null);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const dismissErrorRef = useRef<(() => void) | null>(null);
  const appliedInitialSeekRef = useRef(false);
  const lastProgressSyncRef = useRef(0);
  const tokenRefreshedRef = useRef(false);

  const [mounted, setMounted] = useState(false);
  const [activeSrc, setActiveSrc] = useState<string | undefined>(hlsUrl);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setActiveSrc(hlsUrl);
    appliedInitialSeekRef.current = false;
    tokenRefreshedRef.current = false;
    setPlayerError(null);
  }, [hlsUrl, fallbackUrl]);

  const hlsSource = useMemo<HlsSource | null>(
    () =>
      activeSrc
        ? {
            src: activeSrc,
            type: 'application/vnd.apple.mpegurl',
            capRenditionToPlayerSize: true,
            engine: HLS_ENGINE_CONFIG,
          }
        : null,
    [activeSrc],
  );

  // Attach hls.js fatal error / expired playback-token recovery onto Video.js's HlsJsAdapter.engine
  useEffect(() => {
    if (!mounted || !activeSrc) return;
    let attachedEngine: Hls | null = null;
    let mediaRecovered = false;
    let networkRetries = 0;

    const handleHlsError = async (
      _ev: unknown,
      data: { fatal?: boolean; type?: string; response?: { code?: number } },
    ) => {
      if (!data?.fatal) return;
      const httpStatus = data.response?.code;

      if (
        (httpStatus === 401 || httpStatus === 403) &&
        onRefreshStreamUrl &&
        !tokenRefreshedRef.current
      ) {
        tokenRefreshedRef.current = true;
        dismissErrorRef.current?.();
        const refreshed = await onRefreshStreamUrl().catch(() => null);
        if (refreshed) {
          setActiveSrc(refreshed);
          return;
        }
      }

      if (!attachedEngine) return;

      if (
        data.type === Hls.ErrorTypes.NETWORK_ERROR &&
        networkRetries < 2
      ) {
        networkRetries += 1;
        dismissErrorRef.current?.();
        attachedEngine.startLoad();
        return;
      }

      if (
        data.type === Hls.ErrorTypes.MEDIA_ERROR &&
        !mediaRecovered
      ) {
        mediaRecovered = true;
        dismissErrorRef.current?.();
        attachedEngine.recoverMediaError();
        return;
      }

      dismissErrorRef.current?.();
      setPlayerError('Unable to stream video. Please check your connection or retry.');
    };

    const bindTimer = setInterval(() => {
      const engine = hlsMediaRef.current?.engine ?? null;
      if (engine && engine !== attachedEngine) {
        attachedEngine = engine;
        engine.on(Hls.Events.ERROR, handleHlsError);
        clearInterval(bindTimer);
      }
    }, 150);

    return () => {
      clearInterval(bindTimer);
      if (attachedEngine) {
        attachedEngine.off(Hls.Events.ERROR, handleHlsError);
      }
    };
  }, [mounted, activeSrc, reloadNonce, onRefreshStreamUrl]);

  const handleLoadedMetadata = () => {
    const media = videoElementRef.current;
    if (!media) return;
    if (
      !appliedInitialSeekRef.current &&
      initialPositionSeconds > 3 &&
      Number.isFinite(media.duration) &&
      initialPositionSeconds < media.duration - 2
    ) {
      media.currentTime = initialPositionSeconds;
      appliedInitialSeekRef.current = true;
    }
  };

  const emitProgress = (force = false) => {
    const media = videoElementRef.current;
    if (!media || !onProgressPosition) return;
    const duration = Number(media.duration || 0);
    const current = Number(media.currentTime || 0);
    if (!Number.isFinite(duration) || duration <= 0) return;

    const now = Date.now();
    if (!force && now - lastProgressSyncRef.current < 10_000) {
      return;
    }
    lastProgressSyncRef.current = now;
    onProgressPosition(current, duration);
  };

  const handleNativeStreamError = () => {
    if (hlsMediaRef.current?.engine) return;
    if (activeSrc && onRefreshStreamUrl && !tokenRefreshedRef.current) {
      tokenRefreshedRef.current = true;
      dismissErrorRef.current?.();
      void onRefreshStreamUrl()
        .then((refreshed) => {
          if (refreshed) {
            setActiveSrc(refreshed);
          } else {
            setPlayerError(
              'Unable to play video stream. Please check your connection or retry.',
            );
          }
        })
        .catch(() => {
          setPlayerError(
            'Unable to play video stream. Please check your connection or retry.',
          );
        });
      return;
    }

    dismissErrorRef.current?.();
    setPlayerError(
      activeSrc
        ? 'Unable to play video stream. Please check your connection or retry.'
        : 'Unable to load video file. Please check your connection or retry.',
    );
  };

  const captionTracks = useMemo(
    () =>
      captions.map((track, idx) =>
        track.signedUrl ? (
          <track
            key={track.id}
            kind="subtitles"
            src={track.signedUrl}
            srcLang={track.language}
            label={track.label}
            default={idx === 0}
          />
        ) : null,
      ),
    [captions],
  );

  const sharedMediaProps = {
    ref: videoElementRef,
    crossOrigin: 'anonymous' as const,
    playsInline: true,
    preload: 'metadata' as const,
    onLoadedMetadata: handleLoadedMetadata,
    onTimeUpdate: () => emitProgress(false),
    onPause: () => emitProgress(true),
    onEnded: () => {
      emitProgress(true);
      onEnded?.();
    },
    onError: handleNativeStreamError,
  };

  if (!activeSrc && !fallbackUrl) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-xl bg-muted text-muted-foreground">
        <PlayCircle className="h-12 w-12" />
      </div>
    );
  }

  if (!mounted) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
        {posterUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterUrl}
            alt={title || 'Lesson video'}
            className="h-full w-full object-cover"
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
      {/* Video.js v10 skin uses native @layer directives that conflict with Tailwind v3 PostCSS if imported into CSS modules */}
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/vendor/videojs-skin.css" precedence="default" />
      <VideoPlayer
        title={title}
        poster={posterUrl}
        defaultPlaybackRates={PLAYBACK_RATES}
      >
        <VideoPlayerErrorBridge
          suppressNativeDialog={Boolean(playerError)}
          dismissErrorRef={dismissErrorRef}
        />
        <VideoSkin
          className="h-full w-full"
          style={
            {
              '--media-border-radius': '0.75rem',
            } as React.CSSProperties
          }
        >
          {hlsSource ? (
            <HlsJsVideo
              key={`${activeSrc}-${reloadNonce}`}
              {...sharedMediaProps}
              mediaRef={hlsMediaRef}
              source={hlsSource}
              aria-label={title || 'Lesson HLS video player'}
            >
              {captionTracks}
            </HlsJsVideo>
          ) : (
            <Video
              key={`${fallbackUrl}-${reloadNonce}`}
              {...sharedMediaProps}
              src={fallbackUrl}
              aria-label={title || 'Lesson video player'}
            >
              {captionTracks}
            </Video>
          )}
        </VideoSkin>
      </VideoPlayer>

      {playerError ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80 p-4 text-center text-white">
          <p className="text-sm">{playerError}</p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setPlayerError(null);
              tokenRefreshedRef.current = false;
              dismissErrorRef.current?.();
              setReloadNonce((n) => n + 1);
            }}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Retry Stream
          </Button>
        </div>
      ) : null}
    </div>
  );
}
