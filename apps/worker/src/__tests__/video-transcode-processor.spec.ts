import { EventEmitter } from 'events';
import fs from 'fs-extra';
import path from 'path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VideoProcessingStatus,
  type VideoTranscodeLiveProgress,
} from '@openlms/types';

vi.mock('child_process', () => ({
  spawn: vi.fn(() => {
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter & { setEncoding: (enc: string) => void };
      stderr: EventEmitter & { setEncoding: (enc: string) => void };
      kill: ReturnType<typeof vi.fn>;
    };
    child.stdout = Object.assign(new EventEmitter(), {
      setEncoding: vi.fn(),
    });
    child.stderr = Object.assign(new EventEmitter(), {
      setEncoding: vi.fn(),
    });
    child.kill = vi.fn();

    setTimeout(() => {
      child.stdout.emit('data', 'out_time_us=5000000\n');
      child.stdout.emit('data', 'out_time_us=10000000\n');
    }, 5);
    setTimeout(() => {
      child.emit('close', 0, null);
    }, 20);

    return child;
  }),
}));

vi.mock('../ffmpeg/media-probe', () => ({
  probeMediaFile: vi.fn().mockResolvedValue({
    width: 640,
    height: 360,
    durationSeconds: 20,
    fps: 24,
    hasAudio: true,
    rotation: 0,
  }),
  generateVisualPreviews: vi.fn().mockResolvedValue({
    posterPath: '/tmp/poster.jpg',
    thumbnailVttPath: '/tmp/thumbnails.vtt',
    storyboardPath: '/tmp/storyboard.jpg',
  }),
}));

import { WorkerVideoAssetModel } from '../db/video-asset.model';
import { createVideoTranscodeProcessor } from '../processor/video-transcode.processor';
import type { VideoProgressStore } from '../storage/redis-progress.store';

const baseConfig = {
  redisUrl: 'redis://127.0.0.1:6379',
  mongodbUri: 'mongodb://127.0.0.1:27017/openlms',
  queueName: 'video-transcoding',
  storageProvider: 's3' as const,
  localUploadPath: '/tmp/uploads',
  awsRegion: 'ap-mumbai-1',
  awsBucketName: 'openlms',
  concurrency: 1,
  uploadConcurrency: 12,
  ffmpegThreads: 0,
  ffmpegPreset: 'veryfast' as const,
  ffmpegScaleFlags: 'bilinear' as const,
  ffmpegCrf: 24,
  abrLadderMode: 'compact' as const,
  videoPassthroughEnabled: true,
  ffmpegBin: 'ffmpeg',
  ffprobeBin: 'ffprobe',
  maxDurationSeconds: 14400,
  jobTimeoutMs: 60000,
  hlsSegmentDurationSeconds: 2,
};

describe('createVideoTranscodeProcessor Redis live state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes intermediate states to Redis and persists full metadata to MongoDB only on completion', async () => {
    vi.spyOn(WorkerVideoAssetModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'vid-1',
        tenant_id: 'ten-1',
        status: VideoProcessingStatus.QUEUED,
        progress_percent: 2,
        processing_version: 1,
      }),
    } as any);

    const dbUpdates: Array<Record<string, any>> = [];
    vi.spyOn(WorkerVideoAssetModel, 'findOneAndUpdate').mockImplementation(((_q: any, update: any) => {
      dbUpdates.push(update.$set);
      return Promise.resolve({} as any);
    }) as any);

    const progressUpdates: VideoTranscodeLiveProgress[] = [];
    const terminalEvents: VideoTranscodeLiveProgress[] = [];
    const cleared: Array<{ tenantId: string; videoId: string }> = [];
    const progressStore: VideoProgressStore = {
      setProgress: vi.fn(async (p) => {
        progressUpdates.push(p);
      }),
      publishTerminalEvent: vi.fn(async (p) => {
        terminalEvents.push(p);
      }),
      clearProgress: vi.fn(async (tenantId, videoId) => {
        cleared.push({ tenantId, videoId });
      }),
    };

    const storageMock: any = {
      downloadToFile: vi.fn(async (_key: string, destPath: string) => {
        await fs.ensureDir(path.dirname(destPath));
        await fs.writeFile(destPath, 'mock-mp4-bytes');
      }),
      uploadHlsDirectoryAtomically: vi.fn(async ({ remotePrefix }) => ({
        masterKey: `${remotePrefix}/master.m3u8`,
        dirByteSizes: new Map([['v0', 1024]]),
        totalOutputBytes: 1024,
      })),
    };

    const { processor } = createVideoTranscodeProcessor(
      baseConfig,
      storageMock,
      progressStore,
    );

    const result = await processor({
      id: 'video-vid-1-v1',
      data: {
        videoId: 'vid-1',
        tenantId: 'ten-1',
        sourceKey: 'tenants/ten-1/videos/vid-1/source/input.mp4',
        version: 1,
      },
      attemptsMade: 0,
      opts: { attempts: 3 },
      updateProgress: vi.fn().mockResolvedValue(undefined),
    } as any);

    expect(result).toEqual({
      ready: true,
      masterKey: 'tenants/ten-1/videos/vid-1/hls/v1/master.m3u8',
      renditionCount: 1,
    });

    expect(progressUpdates.map((p) => p.status)).toEqual(
      expect.arrayContaining([
        VideoProcessingStatus.VALIDATING,
        VideoProcessingStatus.TRANSCODING,
        VideoProcessingStatus.PACKAGING,
      ]),
    );
    expect(
      progressUpdates.some((p) => p.processingStage?.includes('Encoding HLS bitrates')),
    ).toBe(true);
    expect(dbUpdates).toHaveLength(1);
    expect(dbUpdates[0]).toMatchObject({
      status: VideoProcessingStatus.READY,
      progress_percent: 100,
      hls_master_key: 'tenants/ten-1/videos/vid-1/hls/v1/master.m3u8',
      poster_key: 'tenants/ten-1/videos/vid-1/hls/v1/poster.jpg',
      width: 640,
      height: 360,
      has_audio: true,
    });
    expect(cleared).toEqual([{ tenantId: 'ten-1', videoId: 'vid-1' }]);
    expect(terminalEvents).toHaveLength(1);
    expect(terminalEvents[0]).toMatchObject({
      videoId: 'vid-1',
      status: VideoProcessingStatus.READY,
      progressPercent: 100,
    });
  });

  it('persists FAILED status to MongoDB and clears Redis live state when transcoding breaks', async () => {
    vi.spyOn(WorkerVideoAssetModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'vid-2',
        tenant_id: 'ten-1',
        status: VideoProcessingStatus.QUEUED,
        progress_percent: 2,
        processing_version: 1,
      }),
    } as any);

    const dbUpdates: Array<Record<string, any>> = [];
    vi.spyOn(WorkerVideoAssetModel, 'findOneAndUpdate').mockImplementation(((_q: any, update: any) => {
      dbUpdates.push(update.$set);
      return Promise.resolve({} as any);
    }) as any);

    const progressStore: VideoProgressStore = {
      setProgress: vi.fn().mockResolvedValue(undefined),
      publishTerminalEvent: vi.fn().mockResolvedValue(undefined),
      clearProgress: vi.fn().mockResolvedValue(undefined),
    };

    const storageMock: any = {
      downloadToFile: vi
        .fn()
        .mockRejectedValue(new Error('S3 key not found in bucket')),
    };

    const { processor } = createVideoTranscodeProcessor(
      baseConfig,
      storageMock,
      progressStore,
    );

    await expect(
      processor({
        id: 'video-vid-2-v1',
        data: {
          videoId: 'vid-2',
          tenantId: 'ten-1',
          sourceKey: 'tenants/ten-1/videos/vid-2/source/missing.mp4',
          version: 1,
        },
        attemptsMade: 2,
        opts: { attempts: 3 },
        updateProgress: vi.fn().mockResolvedValue(undefined),
      } as any),
    ).rejects.toThrow('S3 key not found in bucket');

    expect(progressStore.setProgress).toHaveBeenCalledTimes(1);
    expect(dbUpdates).toHaveLength(1);
    expect(dbUpdates[0]).toMatchObject({
      status: VideoProcessingStatus.FAILED,
      processing_stage: 'Processing failed',
      error_message: 'S3 key not found in bucket',
    });
    expect(progressStore.clearProgress).toHaveBeenCalledWith('ten-1', 'vid-2');
    expect(progressStore.publishTerminalEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId: 'vid-2',
        status: VideoProcessingStatus.FAILED,
      }),
    );
  });

  it('kills active FFmpeg subprocess on cancelJob and skips preview/upload without writing FAILED', async () => {
    vi.spyOn(WorkerVideoAssetModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'vid-cancel-1',
        tenant_id: 'ten-1',
        status: VideoProcessingStatus.QUEUED,
        progress_percent: 2,
        processing_version: 1,
      }),
    } as any);

    const dbUpdates: Array<Record<string, any>> = [];
    vi.spyOn(WorkerVideoAssetModel, 'findOneAndUpdate').mockImplementation(((_q: any, update: any) => {
      dbUpdates.push(update.$set);
      return Promise.resolve({} as any);
    }) as any);

    const progressStore: VideoProgressStore = {
      setProgress: vi.fn().mockResolvedValue(undefined),
      publishTerminalEvent: vi.fn().mockResolvedValue(undefined),
      clearProgress: vi.fn().mockResolvedValue(undefined),
      isCancelled: vi.fn().mockResolvedValue(false),
    };

    const uploadSpy = vi.fn();
    const storageMock: any = {
      downloadToFile: vi.fn(async (_key: string, destPath: string) => {
        await fs.ensureDir(path.dirname(destPath));
        await fs.writeFile(destPath, 'mock-mp4-bytes');
      }),
      uploadHlsDirectoryAtomically: uploadSpy,
    };

    const { processor, tracker } = createVideoTranscodeProcessor(
      baseConfig,
      storageMock,
      progressStore,
    );

    const jobPromise = processor({
      id: 'video-vid-cancel-1-v1',
      data: {
        videoId: 'vid-cancel-1',
        tenantId: 'ten-1',
        sourceKey: 'tenants/ten-1/videos/vid-cancel-1/source/input.mp4',
        version: 1,
      },
      attemptsMade: 0,
      opts: { attempts: 3 },
      updateProgress: vi.fn().mockResolvedValue(undefined),
    } as any);

    await new Promise((resolve) => setTimeout(resolve, 10));
    const cancelled = tracker.cancelJob('ten-1', 'vid-cancel-1', 1, 'deleted');
    expect(cancelled).toBe(true);

    const result = await jobPromise;
    expect(result).toEqual({ cancelled: true, reason: 'deleted' });
    expect(uploadSpy).not.toHaveBeenCalled();
    expect(dbUpdates).toHaveLength(0);
    expect(progressStore.publishTerminalEvent).not.toHaveBeenCalled();
    expect(progressStore.clearProgress).toHaveBeenCalledWith(
      'ten-1',
      'vid-cancel-1',
    );
  });

  it('aborts before upload when Redis cancel flag is set even if Pub/Sub missed the signal', async () => {
    vi.spyOn(WorkerVideoAssetModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: 'vid-cancel-2',
        tenant_id: 'ten-1',
        status: VideoProcessingStatus.QUEUED,
        progress_percent: 2,
        processing_version: 1,
      }),
    } as any);

    const uploadSpy = vi.fn();
    const isCancelledMock = vi
      .fn()
      .mockResolvedValueOnce(false) // before start
      .mockResolvedValueOnce(false) // after download
      .mockResolvedValueOnce(false) // after probe
      .mockResolvedValue(true); // during transcode / before upload

    const progressStore: VideoProgressStore = {
      setProgress: vi.fn().mockResolvedValue(undefined),
      publishTerminalEvent: vi.fn().mockResolvedValue(undefined),
      clearProgress: vi.fn().mockResolvedValue(undefined),
      isCancelled: isCancelledMock,
    };

    const storageMock: any = {
      downloadToFile: vi.fn(async (_key: string, destPath: string) => {
        await fs.ensureDir(path.dirname(destPath));
        await fs.writeFile(destPath, 'mock-mp4-bytes');
      }),
      uploadHlsDirectoryAtomically: uploadSpy,
    };

    const { processor } = createVideoTranscodeProcessor(
      baseConfig,
      storageMock,
      progressStore,
    );

    const result = await processor({
      id: 'video-vid-cancel-2-v1',
      data: {
        videoId: 'vid-cancel-2',
        tenantId: 'ten-1',
        sourceKey: 'tenants/ten-1/videos/vid-cancel-2/source/input.mp4',
        version: 1,
      },
      attemptsMade: 0,
      opts: { attempts: 3 },
      updateProgress: vi.fn().mockResolvedValue(undefined),
    } as any);

    expect(result).toEqual({ cancelled: true, reason: 'deleted' });
    expect(uploadSpy).not.toHaveBeenCalled();
    expect(progressStore.publishTerminalEvent).not.toHaveBeenCalled();
  });
});
