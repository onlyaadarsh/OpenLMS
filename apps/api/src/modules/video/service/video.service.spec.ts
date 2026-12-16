import { ConfigService } from '@nestjs/config';
import {
  buildVideoProgressCacheKey,
  VideoProcessingStatus,
} from '@openlms/types';
import { VideoService } from './video.service';

describe('VideoService live Redis progress overlay', () => {
  function createService(cacheGetValue: unknown = null) {
    const cacheService: any = {
      get: jest.fn().mockResolvedValue(cacheGetValue),
      del: jest.fn().mockResolvedValue(undefined),
    };

    const storageMock: any = {
      getSignedDownloadUrl: jest.fn().mockResolvedValue('https://cdn.example.com/poster.jpg'),
    };

    const service = new VideoService(
      new ConfigService({}),
      {} as any,
      {} as any,
      { buildPlaybackDescriptor: jest.fn().mockResolvedValue({}) } as any,
      {} as any,
      storageMock,
      cacheService,
    );

    return { service, cacheService };
  }

  it('overlays live Redis progress for non-terminal jobs with matching processingVersion', async () => {
    const { service, cacheService } = createService({
      videoId: 'vid-1',
      tenantId: 'ten-1',
      processingVersion: 2,
      status: VideoProcessingStatus.TRANSCODING,
      progressPercent: 54,
      processingStage: 'Encoding HLS bitrates (54%)',
      durationSeconds: 120,
      width: 1920,
      height: 1080,
      fps: 30,
      hasAudio: true,
      updatedAt: '2026-12-16T18:20:00.000Z',
    });

    const summary = await service.toSummary('ten-1', {
      _id: 'vid-1',
      tenant_id: 'ten-1',
      title: 'Lesson 1',
      original_file_name: 'lesson.mp4',
      mime_type: 'video/mp4',
      source_key: 'tenants/ten-1/videos/vid-1/source/lesson.mp4',
      source_size_bytes: 1000,
      status: VideoProcessingStatus.QUEUED,
      progress_percent: 2,
      processing_stage: 'Queued for adaptive HLS transcoding',
      processing_version: 2,
      created_by: 'user-1',
    });

    expect(cacheService.get).toHaveBeenCalledWith(
      buildVideoProgressCacheKey('ten-1', 'vid-1'),
    );
    expect(summary).toMatchObject({
      status: VideoProcessingStatus.TRANSCODING,
      progressPercent: 54,
      processingStage: 'Encoding HLS bitrates (54%)',
      durationSeconds: 120,
      width: 1920,
      height: 1080,
    });
  });

  it('ignores stale Redis progress from older versions or on READY DB docs', async () => {
    const { service: mismatchService } = createService({
      videoId: 'vid-1',
      tenantId: 'ten-1',
      processingVersion: 1,
      status: VideoProcessingStatus.TRANSCODING,
      progressPercent: 40,
      updatedAt: '2026-12-16T18:20:00.000Z',
    });

    const staleIgnored = await mismatchService.toSummary('ten-1', {
      _id: 'vid-1',
      tenant_id: 'ten-1',
      title: 'Lesson 1',
      original_file_name: 'lesson.mp4',
      mime_type: 'video/mp4',
      source_key: 'tenants/ten-1/videos/vid-1/source/lesson.mp4',
      source_size_bytes: 1000,
      status: VideoProcessingStatus.QUEUED,
      progress_percent: 2,
      processing_version: 2,
      created_by: 'user-1',
    });

    expect(staleIgnored.status).toBe(VideoProcessingStatus.QUEUED);
    expect(staleIgnored.progressPercent).toBe(2);

    const { service: readyService, cacheService: readyCache } = createService({
      videoId: 'vid-1',
      tenantId: 'ten-1',
      processingVersion: 2,
      status: VideoProcessingStatus.PACKAGING,
      progressPercent: 85,
      updatedAt: '2026-12-16T18:20:00.000Z',
    });

    const readySummary = await readyService.toSummary('ten-1', {
      _id: 'vid-1',
      tenant_id: 'ten-1',
      title: 'Lesson 1',
      original_file_name: 'lesson.mp4',
      mime_type: 'video/mp4',
      source_key: 'tenants/ten-1/videos/vid-1/source/lesson.mp4',
      source_size_bytes: 1000,
      status: VideoProcessingStatus.READY,
      progress_percent: 100,
      processing_version: 2,
      created_by: 'user-1',
    });

    expect(readyCache.get).not.toHaveBeenCalled();
    expect(readySummary.status).toBe(VideoProcessingStatus.READY);
    expect(readySummary.progressPercent).toBe(100);
  });

  it('fetches batch progress from Redis first and only queries MongoDB for cleared IDs', async () => {
    const idLive = '6b22d00ed3194de2139a289b';
    const idReady = '6b22d00ed3194de2139a289c';
    const cacheService: any = {
      get: jest.fn(async (key: string) => {
        if (key.endsWith(idLive)) {
          return {
            videoId: idLive,
            tenantId: 'ten-1',
            processingVersion: 1,
            status: VideoProcessingStatus.TRANSCODING,
            progressPercent: 62,
            processingStage: 'Encoding HLS bitrates (62%)',
            updatedAt: '2026-12-16T18:30:00.000Z',
          };
        }
        return null;
      }),
      del: jest.fn(),
    };
    const videoRepo: any = {
      findManyByIdsLean: jest.fn().mockResolvedValue([
        {
          _id: idReady,
          tenant_id: 'ten-1',
          processing_version: 1,
          status: VideoProcessingStatus.READY,
          progress_percent: 100,
          processing_stage: 'Adaptive HLS stream ready',
        },
      ]),
    };
    const storageMock: any = { getSignedDownloadUrl: jest.fn() };
    const service = new VideoService(
      new ConfigService({}),
      videoRepo,
      {} as any,
      {
        getCachedSignedDownloadUrl: jest.fn(),
        buildPlaybackDescriptor: jest.fn(),
      } as any,
      {} as any,
      storageMock,
      cacheService,
    );

    const snapshots = await service.getProgressSnapshots('ten-1', [
      idLive,
      idReady,
    ]);

    expect(videoRepo.findManyByIdsLean).toHaveBeenCalledWith('ten-1', [idReady]);
    expect(storageMock.getSignedDownloadUrl).not.toHaveBeenCalled();
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]).toMatchObject({
      videoId: idLive,
      status: VideoProcessingStatus.TRANSCODING,
      progressPercent: 62,
    });
    expect(snapshots[1]).toMatchObject({
      videoId: idReady,
      status: VideoProcessingStatus.READY,
      progressPercent: 100,
    });
  });
});
