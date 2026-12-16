import { execFile } from 'child_process';
import fs from 'fs-extra';
import { promisify } from 'util';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VideoProcessingStatus,
  type VideoTranscodeLiveProgress,
} from '@openlms/types';
import { WorkerVideoAssetModel } from '../db/video-asset.model';
import { createVideoTranscodeProcessor } from '../processor/video-transcode.processor';
import type { VideoProgressStore } from '../storage/redis-progress.store';

const execFileAsync = promisify(execFile);

const baseConfig = {
  redisUrl: 'redis://127.0.0.1:6379',
  mongodbUri: 'mongodb://127.0.0.1:27017/openlms',
  queueName: 'video-transcoding',
  storageProvider: 's3' as const,
  localUploadPath: '/tmp/uploads',
  awsRegion: 'ap-mumbai-1',
  awsBucketName: 'openlms',
  concurrency: 1,
  ffmpegThreads: 1,
  ffmpegBin: 'ffmpeg',
  ffprobeBin: 'ffprobe',
  maxDurationSeconds: 14400,
  jobTimeoutMs: 60000,
  hlsSegmentDurationSeconds: 2,
};

describe('createVideoTranscodeProcessor Redis live state', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
        await fs.ensureDir(require('path').dirname(destPath));
        await execFileAsync('ffmpeg', [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'testsrc=size=640x360:rate=24:duration=1.5',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=1.5',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          destPath,
        ]);
      }),
      uploadHlsDirectoryAtomically: vi.fn(async ({ remotePrefix }) => ({
        masterKey: `${remotePrefix}/master.m3u8`,
        dirByteSizes: new Map([['v0', 1024]]),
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
});
