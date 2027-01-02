import { spawn } from 'child_process';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { Job, UnrecoverableError } from 'bullmq';
import {
  VideoProcessingStatus,
  type VideoRendition,
  type VideoTranscodeJobPayload,
  type VideoTranscodeLiveProgress,
} from '@openlms/types';
import type { WorkerConfig } from '../config';
import { WorkerVideoAssetModel } from '../db/video-asset.model';
import {
  buildFfmpegHlsArgs,
  computeStoryboardSpec,
  getDisplayDimensions,
  selectAbrLadder,
} from '../ffmpeg/abr-ladder';
import {
  generateVisualPreviews,
  probeMediaFile,
} from '../ffmpeg/media-probe';
import type { VideoProgressStore } from '../storage/redis-progress.store';
import { WorkerStorage } from '../storage/worker-storage';

export interface ActiveSubprocessTracker {
  cancelAll(): void;
  cancelJob(
    tenantId: string,
    videoId: string,
    version?: number,
    reason?: 'deleted' | 'superseded',
  ): boolean;
}

class TranscodeCancelledError extends Error {
  constructor(public readonly reason: string) {
    super(`Transcode cancelled: ${reason}`);
    this.name = 'TranscodeCancelledError';
  }
}

interface ActiveJobHandle {
  tenantId: string;
  videoId: string;
  version: number;
  aborted: boolean;
  cancelReason: 'deleted' | 'superseded';
  process?: ReturnType<typeof spawn>;
  killTimer?: NodeJS.Timeout;
}

export function createVideoTranscodeProcessor(
  config: WorkerConfig,
  storage: WorkerStorage,
  progressStore?: VideoProgressStore,
) {
  const activeProcesses = new Set<ReturnType<typeof spawn>>();
  const activeJobs = new Map<string, ActiveJobHandle>();

  const killSubprocessGracefully = (handle: ActiveJobHandle) => {
    const proc = handle.process;
    if (!proc) return;
    try {
      proc.kill('SIGTERM');
    } catch {
      return;
    }
    if (!handle.killTimer) {
      handle.killTimer = setTimeout(() => {
        try {
          if (activeProcesses.has(proc)) {
            proc.kill('SIGKILL');
          }
        } catch {
          // ignore already-exited child
        }
      }, 3000);
      handle.killTimer.unref?.();
    }
  };

  const runFfmpegWithProgress = (params: {
    args: string[];
    durationSeconds: number;
    handle: ActiveJobHandle;
    onProgress: (fraction: number) => void;
  }) => {
    return new Promise<void>((resolve, reject) => {
      if (params.handle.aborted) {
        reject(new TranscodeCancelledError(params.handle.cancelReason));
        return;
      }

      const child = spawn(config.ffmpegBin, params.args, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      activeProcesses.add(child);
      params.handle.process = child;

      let stderrTail = '';
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          child.kill('SIGTERM');
          settled = true;
          reject(
            new Error(
              `FFmpeg job exceeded timeout (${config.jobTimeoutMs}ms)`,
            ),
          );
        }
      }, config.jobTimeoutMs);

      const clearChildRefs = () => {
        clearTimeout(timer);
        if (params.handle.killTimer) {
          clearTimeout(params.handle.killTimer);
          params.handle.killTimer = undefined;
        }
        activeProcesses.delete(child);
        if (params.handle.process === child) {
          params.handle.process = undefined;
        }
      };

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        const match = /out_time_us=(\d+)/.exec(chunk);
        if (match && params.durationSeconds > 0) {
          const outSeconds = Number(match[1]) / 1_000_000;
          const fraction = Math.max(
            0,
            Math.min(1, outSeconds / params.durationSeconds),
          );
          params.onProgress(fraction);
        }
      });

      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => {
        stderrTail = (stderrTail + chunk).slice(-2000);
      });

      child.on('error', (err) => {
        clearChildRefs();
        if (!settled) {
          settled = true;
          if (params.handle.aborted) {
            reject(new TranscodeCancelledError(params.handle.cancelReason));
          } else {
            reject(err);
          }
        }
      });

      child.on('close', (code, signal) => {
        clearChildRefs();
        if (settled) return;
        settled = true;
        if (params.handle.aborted) {
          reject(new TranscodeCancelledError(params.handle.cancelReason));
        } else if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              `FFmpeg exited with code ${code ?? 'null'} (signal ${signal ?? 'none'}): ${stderrTail.trim()}`,
            ),
          );
        }
      });
    });
  };

  const processor = async (job: Job<VideoTranscodeJobPayload>) => {
    const { videoId, tenantId, sourceKey, version } = job.data;

    if (await progressStore?.isCancelled?.(tenantId, videoId)) {
      console.log(
        `[worker] Cancelled job ${job.id} (video=${videoId}, v${version}): cancelled before start`,
      );
      await progressStore?.clearProgress(tenantId, videoId);
      return { cancelled: true, reason: 'Video deleted or superseded' };
    }

    const currentDoc = await WorkerVideoAssetModel.findOne({
      _id: videoId,
      tenant_id: tenantId,
    }).lean();

    if (!currentDoc || currentDoc.status === VideoProcessingStatus.DELETED) {
      return { skipped: true, reason: 'Video asset no longer exists' };
    }

    if (Number(currentDoc.processing_version || 1) !== version) {
      return {
        skipped: true,
        reason: `Superseded by version ${currentDoc.processing_version}`,
      };
    }

    const jobKey = `${tenantId}:${videoId}`;
    const handle: ActiveJobHandle = {
      tenantId,
      videoId,
      version,
      aborted: false,
      cancelReason: 'deleted',
    };
    activeJobs.set(jobKey, handle);

    const workDir = path.join(
      os.tmpdir(),
      `openlms-hls-${videoId}-v${version}-${Date.now()}`,
    );
    const inputPath = path.join(
      workDir,
      `source${path.extname(sourceKey) || '.mp4'}`,
    );
    const hlsOutputDir = path.join(workDir, 'hls');

    const assertNotCancelled = async () => {
      if (handle.aborted) {
        throw new TranscodeCancelledError(handle.cancelReason);
      }
      if (await progressStore?.isCancelled?.(tenantId, videoId)) {
        handle.aborted = true;
        handle.cancelReason = 'deleted';
        throw new TranscodeCancelledError('deleted');
      }
      const doc = await WorkerVideoAssetModel.findOne({
        _id: videoId,
        tenant_id: tenantId,
      }).lean();
      if (!doc || doc.status === VideoProcessingStatus.DELETED) {
        handle.aborted = true;
        handle.cancelReason = 'deleted';
        throw new TranscodeCancelledError('deleted');
      }
      if (Number(doc.processing_version || 1) !== version) {
        handle.aborted = true;
        handle.cancelReason = 'superseded';
        throw new TranscodeCancelledError('superseded');
      }
    };

    const safeDbUpdate = async (fields: Record<string, any>) => {
      await WorkerVideoAssetModel.findOneAndUpdate(
        {
          _id: videoId,
          tenant_id: tenantId,
          processing_version: version,
          status: { $ne: VideoProcessingStatus.DELETED },
        },
        { $set: fields },
      );
    };

    const liveState: VideoTranscodeLiveProgress = {
      videoId,
      tenantId,
      processingVersion: version,
      status: currentDoc.status,
      progressPercent: Number(currentDoc.progress_percent || 0),
      processingStage: currentDoc.processing_stage,
      durationSeconds: currentDoc.duration_seconds,
      width: currentDoc.width,
      height: currentDoc.height,
      fps: currentDoc.fps,
      hasAudio: currentDoc.has_audio,
      updatedAt: new Date().toISOString(),
    };

    const reportLiveProgress = async (
      patch: Partial<
        Pick<
          VideoTranscodeLiveProgress,
          | 'status'
          | 'progressPercent'
          | 'processingStage'
          | 'durationSeconds'
          | 'width'
          | 'height'
          | 'fps'
          | 'hasAudio'
          | 'errorMessage'
        >
      >,
    ) => {
      if (handle.aborted) return;
      Object.assign(liveState, patch, {
        updatedAt: new Date().toISOString(),
      });
      await job.updateProgress(liveState.progressPercent).catch(() => {});

      if (progressStore) {
        await progressStore.setProgress({ ...liveState });
        return;
      }

      await safeDbUpdate({
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.progressPercent !== undefined
          ? { progress_percent: patch.progressPercent }
          : {}),
        ...(patch.processingStage !== undefined
          ? { processing_stage: patch.processingStage }
          : {}),
        ...(patch.durationSeconds !== undefined
          ? { duration_seconds: patch.durationSeconds }
          : {}),
        ...(patch.width !== undefined ? { width: patch.width } : {}),
        ...(patch.height !== undefined ? { height: patch.height } : {}),
        ...(patch.fps !== undefined ? { fps: patch.fps } : {}),
        ...(patch.hasAudio !== undefined ? { has_audio: patch.hasAudio } : {}),
        ...(patch.errorMessage !== undefined
          ? { error_message: patch.errorMessage }
          : {}),
      });
    };

    try {
      const startedAt = Date.now();
      await fs.ensureDir(hlsOutputDir);

      console.log(
        `[worker] Started job ${job.id} (video=${videoId}, v${version}, source=${sourceKey})`,
      );

      await reportLiveProgress({
        status: VideoProcessingStatus.VALIDATING,
        progressPercent: 5,
        processingStage: 'Downloading and inspecting source video',
        errorMessage: undefined,
      });

      const downloadStart = Date.now();
      await storage.downloadToFile(sourceKey, inputPath);
      const downloadMs = Date.now() - downloadStart;
      await assertNotCancelled();
      const inputSizeBytes = (await fs.stat(inputPath).catch(() => ({ size: 0 }))).size;

      const probeStart = Date.now();
      const probe = await probeMediaFile({
        inputPath,
        ffprobeBin: config.ffprobeBin,
        maxDurationSeconds: config.maxDurationSeconds,
      });
      const probeMs = Date.now() - probeStart;
      await assertNotCancelled();
      const displayDims = getDisplayDimensions(probe);
      const ladder = selectAbrLadder(probe, config.abrLadderMode);
      const storyboardSpec = computeStoryboardSpec(probe.durationSeconds);

      const { args, videoMode, audioMode, renditionsMeta } = buildFfmpegHlsArgs({
        inputPath,
        outputDir: hlsOutputDir,
        probe,
        ladder,
        threads: config.ffmpegThreads,
        hlsSegmentDurationSeconds: config.hlsSegmentDurationSeconds,
        preset: config.ffmpegPreset,
        scaleFlags: config.ffmpegScaleFlags,
        crf: config.ffmpegCrf,
        allowVideoPassthrough: config.videoPassthroughEnabled,
      });

      console.log(
        `[worker] Transcoding video=${videoId} v${version} (${displayDims.width}x${displayDims.height}, ${Math.round(probe.durationSeconds)}s, ${(inputSizeBytes / (1024 * 1024)).toFixed(1)} MB) -> ${ladder.map((r) => r.name).join('/')} (video=${videoMode}, audio=${audioMode}, preset=${config.ffmpegPreset}, threads=${config.ffmpegThreads === 0 ? 'auto' : config.ffmpegThreads})`,
      );

      await reportLiveProgress({
        status: VideoProcessingStatus.TRANSCODING,
        progressPercent: 15,
        processingStage: `Transcoding ${ladder.map((r) => r.name).join(' / ')} adaptive streams`,
        durationSeconds: Math.round(probe.durationSeconds),
        width: displayDims.width,
        height: displayDims.height,
        fps: probe.fps,
        hasAudio: probe.hasAudio,
      });

      let lastReportedPct = 15;
      let lastReportAt = Date.now();
      let lastLoggedPct = 15;
      const transcodeStart = Date.now();

      await runFfmpegWithProgress({
        args,
        durationSeconds: probe.durationSeconds,
        handle,
        onProgress: (fraction) => {
          const pct = Math.min(82, Math.round(15 + fraction * 67));
          const now = Date.now();
          if (pct - lastReportedPct >= 5 || now - lastReportAt >= 3000) {
            lastReportedPct = pct;
            lastReportAt = now;
            void (async () => {
              if (
                !handle.aborted &&
                (await progressStore?.isCancelled?.(tenantId, videoId))
              ) {
                handle.aborted = true;
                handle.cancelReason = 'deleted';
                killSubprocessGracefully(handle);
                return;
              }
              await reportLiveProgress({
                progressPercent: pct,
                processingStage: `Encoding HLS bitrates (${pct}%)`,
              });
            })();
            if (pct - lastLoggedPct >= 10 || pct === 82) {
              lastLoggedPct = pct;
              console.log(
                `[worker] Progress video=${videoId} v${version}: ${pct}% (${Math.round((now - transcodeStart) / 1000)}s elapsed)`,
              );
            }
          }
        },
      });
      const transcodeMs = Date.now() - transcodeStart;

      // Guard before generating previews and strictly before uploading HLS segments
      await assertNotCancelled();

      console.log(
        `[worker] Packaging video=${videoId} v${version}: generating poster & uploading HLS segments (transcodeMs=${transcodeMs})`,
      );

      await reportLiveProgress({
        status: VideoProcessingStatus.PACKAGING,
        progressPercent: 85,
        processingStage: 'Generating poster thumbnails and uploading HLS segments',
      });

      const previewStart = Date.now();
      const previews = await generateVisualPreviews({
        inputPath,
        outputDir: hlsOutputDir,
        durationSeconds: probe.durationSeconds,
        ffmpegBin: config.ffmpegBin,
        storyboardSpec,
      });
      const previewMs = Date.now() - previewStart;

      // Critical guard: never write orphaned HLS files back into storage after deletion
      await assertNotCancelled();

      const remotePrefix = `tenants/${tenantId}/videos/${videoId}/hls/v${version}`;
      const uploadStart = Date.now();
      const { masterKey, dirByteSizes, totalOutputBytes } =
        await storage.uploadHlsDirectoryAtomically({
          localDir: hlsOutputDir,
          remotePrefix,
          concurrency: config.uploadConcurrency,
        });
      const uploadMs = Date.now() - uploadStart;
      const totalMs = Date.now() - startedAt;

      console.log(
        `[worker] Transcode timings video=${videoId} v${version} totalMs=${totalMs} downloadMs=${downloadMs} probeMs=${probeMs} transcodeMs=${transcodeMs} previewMs=${previewMs} uploadMs=${uploadMs} rungs=${ladder.map((r) => r.name).join(',')} preset=${config.ffmpegPreset} scale=${config.ffmpegScaleFlags} video=${videoMode} audio=${audioMode} inBytes=${inputSizeBytes} outBytes=${totalOutputBytes ?? 0}`,
      );

      const renditions: VideoRendition[] = renditionsMeta.map((meta, idx) => ({
        name: meta.name,
        width: meta.width,
        height: meta.height,
        bandwidthBps: meta.bandwidthBps,
        codecs: meta.codecs,
        playlistKey: `${remotePrefix}/${meta.playlistRelPath}`,
        fileSizeBytes: dirByteSizes.get(`v${idx}`) || 0,
      }));

      await safeDbUpdate({
        status: VideoProcessingStatus.READY,
        progress_percent: 100,
        processing_stage: 'Adaptive HLS stream ready',
        hls_master_key: masterKey,
        poster_key: `${remotePrefix}/poster.jpg`,
        ...(previews.thumbnailVttPath
          ? { thumbnail_vtt_key: `${remotePrefix}/thumbnails.vtt` }
          : {}),
        ...(previews.storyboardPath
          ? { thumbnail_sprite_key: `${remotePrefix}/storyboard.jpg` }
          : {}),
        ...(liveState.durationSeconds !== undefined
          ? { duration_seconds: liveState.durationSeconds }
          : {}),
        ...(liveState.width !== undefined ? { width: liveState.width } : {}),
        ...(liveState.height !== undefined ? { height: liveState.height } : {}),
        ...(liveState.fps !== undefined ? { fps: liveState.fps } : {}),
        ...(liveState.hasAudio !== undefined
          ? { has_audio: liveState.hasAudio }
          : {}),
        renditions,
        error_message: undefined,
      });
      await job.updateProgress(100).catch(() => {});
      await progressStore?.clearProgress(tenantId, videoId);
      await progressStore?.publishTerminalEvent?.({
        ...liveState,
        status: VideoProcessingStatus.READY,
        progressPercent: 100,
        processingStage: 'Adaptive HLS stream ready',
        errorMessage: undefined,
        updatedAt: new Date().toISOString(),
      });

      return {
        ready: true,
        masterKey,
        renditionCount: renditions.length,
      };
    } catch (err) {
      if (err instanceof TranscodeCancelledError || handle.aborted) {
        const reason =
          err instanceof TranscodeCancelledError ? err.reason : handle.cancelReason;
        console.log(
          `[worker] Cancelled job ${job.id} (video=${videoId}, v${version}): ${reason}`,
        );
        await progressStore?.clearProgress(tenantId, videoId);
        return { cancelled: true, reason };
      }

      const message =
        err instanceof Error ? err.message : 'Unexpected transcoding failure';
      const isFinalAttempt =
        err instanceof UnrecoverableError ||
        job.attemptsMade + 1 >= (job.opts.attempts ?? 3);
      const nextStatus = isFinalAttempt
        ? VideoProcessingStatus.FAILED
        : VideoProcessingStatus.QUEUED;
      const nextStage = isFinalAttempt
        ? 'Processing failed'
        : 'Retrying after transient error';
      const cleanError = message.slice(0, 1000);

      await safeDbUpdate({
        status: nextStatus,
        processing_stage: nextStage,
        error_message: cleanError,
        ...(liveState.durationSeconds !== undefined
          ? { duration_seconds: liveState.durationSeconds }
          : {}),
        ...(liveState.width !== undefined ? { width: liveState.width } : {}),
        ...(liveState.height !== undefined ? { height: liveState.height } : {}),
        ...(liveState.fps !== undefined ? { fps: liveState.fps } : {}),
        ...(liveState.hasAudio !== undefined
          ? { has_audio: liveState.hasAudio }
          : {}),
      }).catch(() => {});
      await progressStore?.clearProgress(tenantId, videoId);
      await progressStore?.publishTerminalEvent?.({
        ...liveState,
        status: nextStatus,
        processingStage: nextStage,
        errorMessage: cleanError,
        updatedAt: new Date().toISOString(),
      });

      throw err;
    } finally {
      if (handle.killTimer) {
        clearTimeout(handle.killTimer);
      }
      if (activeJobs.get(jobKey) === handle) {
        activeJobs.delete(jobKey);
      }
      await fs.remove(workDir).catch(() => {});
    }
  };

  const tracker: ActiveSubprocessTracker = {
    cancelAll() {
      for (const handle of activeJobs.values()) {
        handle.aborted = true;
        handle.cancelReason = 'deleted';
        killSubprocessGracefully(handle);
      }
      for (const proc of activeProcesses) {
        try {
          proc.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    },
    cancelJob(tenantId, videoId, version, reason = 'deleted') {
      const handle = activeJobs.get(`${tenantId}:${videoId}`);
      if (!handle) return false;
      if (version !== undefined && handle.version !== version) {
        return false;
      }
      handle.aborted = true;
      handle.cancelReason = reason;
      killSubprocessGracefully(handle);
      return true;
    },
  };

  return { processor, tracker };
}
