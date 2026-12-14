import { spawn } from 'child_process';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { Job, UnrecoverableError } from 'bullmq';
import {
  VideoProcessingStatus,
  type VideoRendition,
  type VideoTranscodeJobPayload,
} from '@openlms/types';
import type { WorkerConfig } from '../config';
import { WorkerVideoAssetModel } from '../db/video-asset.model';
import {
  buildFfmpegHlsArgs,
  getDisplayDimensions,
  selectAbrLadder,
} from '../ffmpeg/abr-ladder';
import {
  generateVisualPreviews,
  probeMediaFile,
} from '../ffmpeg/media-probe';
import { WorkerStorage } from '../storage/worker-storage';

export interface ActiveSubprocessTracker {
  cancelAll(): void;
}

export function createVideoTranscodeProcessor(
  config: WorkerConfig,
  storage: WorkerStorage,
) {
  const activeProcesses = new Set<ReturnType<typeof spawn>>();

  const runFfmpegWithProgress = (params: {
    args: string[];
    durationSeconds: number;
    onProgress: (fraction: number) => void;
  }) => {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(config.ffmpegBin, params.args, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      activeProcesses.add(child);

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
        clearTimeout(timer);
        activeProcesses.delete(child);
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      child.on('close', (code, signal) => {
        clearTimeout(timer);
        activeProcesses.delete(child);
        if (settled) return;
        settled = true;
        if (code === 0) {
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

    const workDir = path.join(
      os.tmpdir(),
      `openlms-hls-${videoId}-v${version}-${Date.now()}`,
    );
    const inputPath = path.join(
      workDir,
      `source${path.extname(sourceKey) || '.mp4'}`,
    );
    const hlsOutputDir = path.join(workDir, 'hls');

    const safeUpdate = async (fields: Record<string, any>) => {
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

    try {
      await fs.ensureDir(hlsOutputDir);

      await safeUpdate({
        status: VideoProcessingStatus.VALIDATING,
        progress_percent: 5,
        processing_stage: 'Downloading and inspecting source video',
        error_message: undefined,
      });
      await job.updateProgress(5);

      await storage.downloadToFile(sourceKey, inputPath);

      const probe = await probeMediaFile({
        inputPath,
        ffprobeBin: config.ffprobeBin,
        maxDurationSeconds: config.maxDurationSeconds,
      });
      const displayDims = getDisplayDimensions(probe);
      const ladder = selectAbrLadder(probe);

      await safeUpdate({
        status: VideoProcessingStatus.TRANSCODING,
        progress_percent: 15,
        processing_stage: `Transcoding ${ladder.map((r) => r.name).join(' / ')} adaptive streams`,
        duration_seconds: Math.round(probe.durationSeconds),
        width: displayDims.width,
        height: displayDims.height,
        fps: probe.fps,
        has_audio: probe.hasAudio,
      });
      await job.updateProgress(15);

      const { args, renditionsMeta } = buildFfmpegHlsArgs({
        inputPath,
        outputDir: hlsOutputDir,
        probe,
        ladder,
        threads: config.ffmpegThreads,
        hlsSegmentDurationSeconds: config.hlsSegmentDurationSeconds,
      });

      let lastReportedPct = 15;
      let lastReportAt = Date.now();

      await runFfmpegWithProgress({
        args,
        durationSeconds: probe.durationSeconds,
        onProgress: (fraction) => {
          const pct = Math.min(82, Math.round(15 + fraction * 67));
          const now = Date.now();
          if (pct - lastReportedPct >= 5 || now - lastReportAt >= 3000) {
            lastReportedPct = pct;
            lastReportAt = now;
            void job.updateProgress(pct);
            void safeUpdate({
              progress_percent: pct,
              processing_stage: `Encoding HLS bitrates (${pct}%)`,
            });
          }
        },
      });

      await safeUpdate({
        status: VideoProcessingStatus.PACKAGING,
        progress_percent: 85,
        processing_stage: 'Generating poster thumbnails and uploading HLS segments',
      });
      await job.updateProgress(85);

      const previews = await generateVisualPreviews({
        inputPath,
        outputDir: hlsOutputDir,
        durationSeconds: probe.durationSeconds,
        ffmpegBin: config.ffmpegBin,
      });

      const remotePrefix = `tenants/${tenantId}/videos/${videoId}/hls/v${version}`;
      const { masterKey, dirByteSizes } =
        await storage.uploadHlsDirectoryAtomically({
          localDir: hlsOutputDir,
          remotePrefix,
        });

      const renditions: VideoRendition[] = renditionsMeta.map((meta, idx) => ({
        name: meta.name,
        width: meta.width,
        height: meta.height,
        bandwidthBps: meta.bandwidthBps,
        codecs: meta.codecs,
        playlistKey: `${remotePrefix}/${meta.playlistRelPath}`,
        fileSizeBytes: dirByteSizes.get(`v${idx}`) || 0,
      }));

      await safeUpdate({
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
        renditions,
        error_message: undefined,
      });
      await job.updateProgress(100);

      return {
        ready: true,
        masterKey,
        renditionCount: renditions.length,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected transcoding failure';
      const isFinalAttempt =
        err instanceof UnrecoverableError ||
        job.attemptsMade + 1 >= (job.opts.attempts ?? 3);

      await safeUpdate({
        status: isFinalAttempt
          ? VideoProcessingStatus.FAILED
          : VideoProcessingStatus.QUEUED,
        processing_stage: isFinalAttempt
          ? 'Processing failed'
          : 'Retrying after transient error',
        error_message: message.slice(0, 1000),
      }).catch(() => {});

      throw err;
    } finally {
      await fs.remove(workDir).catch(() => {});
    }
  };

  const tracker: ActiveSubprocessTracker = {
    cancelAll() {
      for (const proc of activeProcesses) {
        proc.kill('SIGTERM');
      }
    },
  };

  return { processor, tracker };
}
