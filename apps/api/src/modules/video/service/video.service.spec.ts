import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  buildVideoProgressCacheKey,
  PLANS,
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

describe('VideoService total video storage cap enforcement', () => {
  const GiB = 1024 ** 3;
  const MiB = 1024 ** 2;
  const TENANT_ID = '6b22d00ed3194de2139a2801';
  const USER_ID = '6b22d00ed3194de2139a2802';
  const VIDEO_ID = '6b22d00ed3194de2139a289b';

  function createQuotaService(options: {
    usedBytes: number;
    plan?: string;
    saasPlansEnabled?: boolean;
    maxVideoStorageBytes?: number | null;
    completedSizeBytes?: number;
  }) {
    const planKey = options.plan || 'starter';
    const planObj = {
      ...PLANS[planKey as keyof typeof PLANS],
      ...(options.maxVideoStorageBytes !== undefined
        ? { maxVideoStorageBytes: options.maxVideoStorageBytes }
        : {}),
    };
    const cacheService: any = {
      get: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(undefined),
    };
    const videoRepo: any = {
      sumStorageBytesByTenant: jest.fn().mockResolvedValue(options.usedBytes),
      create: jest.fn(async (doc: any) => ({
        toObject: () => doc,
      })),
      findById: jest.fn().mockResolvedValue({
        _id: VIDEO_ID,
        tenant_id: TENANT_ID,
        source_key: `tenants/${TENANT_ID}/videos/vid/source/file.mp4`,
        upload_id: 'upl-1',
        status: VideoProcessingStatus.PENDING_UPLOAD,
        processing_version: 1,
      }),
      updateById: jest.fn(async (_t: string, _id: string, patch: any) => ({
        toObject: () => ({
          _id: VIDEO_ID,
          tenant_id: TENANT_ID,
          title: 'Test',
          original_file_name: 'file.mp4',
          mime_type: 'video/mp4',
          source_key: `tenants/${TENANT_ID}/videos/vid/source/file.mp4`,
          created_by: USER_ID,
          ...patch,
        }),
      })),
      deleteById: jest.fn().mockResolvedValue(true),
    };
    const storageMock: any = {
      buildTenantKey: jest.fn((_t: string, prefix: string, name: string) => `${prefix}/${name}`),
      initiateMultipartUpload: jest.fn().mockResolvedValue({
        key: 'tenants/ten-1/videos/vid/source/file.mp4',
        uploadId: 'upl-1',
        uploadMode: 's3_multipart',
      }),
      completeMultipartUpload: jest.fn().mockResolvedValue({
        key: 'tenants/ten-1/videos/vid/source/file.mp4',
        sizeBytes: options.completedSizeBytes ?? 500 * MiB,
      }),
      deletePrefix: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    const tenantRepo: any = {
      findByIdLean: jest.fn().mockResolvedValue({
        _id: TENANT_ID,
        plan: planKey,
      }),
    };
    const planCatalog: any = {
      getPlanEntitlements: jest.fn().mockResolvedValue(planObj),
      listPublicPlans: jest.fn().mockResolvedValue(Object.values(PLANS)),
    };
    const videoQueue: any = {
      enqueueTranscode: jest.fn().mockResolvedValue({
        queued: true,
        jobId: 'job-1',
      }),
    };

    const service = new VideoService(
      new ConfigService({
        SAAS_PLANS_ENABLED:
          options.saasPlansEnabled === false ? 'false' : 'true',
      }),
      videoRepo,
      videoQueue,
      { buildPlaybackDescriptor: jest.fn().mockResolvedValue({}) } as any,
      {} as any,
      storageMock,
      cacheService,
      tenantRepo,
      planCatalog,
    );

    return { service, videoRepo, storageMock, cacheService };
  }

  it('allows large single videos up to total plan storage cap (e.g. 2 GB on Starter)', async () => {
    const { service, storageMock } = createQuotaService({
      usedBytes: 18 * GiB,
      plan: 'starter',
    });

    const result = await service.initiateUpload(TENANT_ID, USER_ID, {
      title: 'Deep Dive Lecture',
      fileName: 'lecture.mp4',
      contentType: 'video/mp4',
      sizeBytes: 2 * GiB,
    });

    expect(storageMock.initiateMultipartUpload).toHaveBeenCalledTimes(1);
    expect(result.video.sourceSizeBytes).toBe(2 * GiB);
  });

  it('rejects uploads exceeding remaining storage with PLAN_LIMIT_REACHED and upgrade hint', async () => {
    const { service, storageMock } = createQuotaService({
      usedBytes: 19 * GiB,
      plan: 'starter',
    });

    let caught: any;
    try {
      await service.initiateUpload(TENANT_ID, USER_ID, {
        title: 'Too Big',
        fileName: 'big.mp4',
        contentType: 'video/mp4',
        sizeBytes: 2 * GiB,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ForbiddenException);
    expect(caught.getResponse()).toMatchObject({
      code: 'PLAN_LIMIT_REACHED',
      limitType: 'video_storage',
      plan: 'starter',
      usedBytes: 19 * GiB,
      requestedBytes: 2 * GiB,
      remainingBytes: GiB,
      maxAllowedBytes: 20 * GiB,
    });
    expect(caught.getResponse().message).toContain('50 GB video storage');
    expect(storageMock.initiateMultipartUpload).not.toHaveBeenCalled();
  });

  it('bypasses quota when SAAS_PLANS_ENABLED=false or maxVideoStorageBytes=null', async () => {
    const oss = createQuotaService({
      usedBytes: 500 * GiB,
      plan: 'free',
      saasPlansEnabled: false,
    });
    await expect(
      oss.service.initiateUpload(TENANT_ID, USER_ID, {
        title: 'OSS Upload',
        fileName: 'oss.mp4',
        contentType: 'video/mp4',
        sizeBytes: 2 * GiB,
      }),
    ).resolves.toBeDefined();

    const unlimited = createQuotaService({
      usedBytes: 500 * GiB,
      plan: 'scale',
      maxVideoStorageBytes: null,
    });
    await expect(
      unlimited.service.initiateUpload(TENANT_ID, USER_ID, {
        title: 'Unlimited Upload',
        fileName: 'unlim.mp4',
        contentType: 'video/mp4',
        sizeBytes: 2 * GiB,
      }),
    ).resolves.toBeDefined();
  });

  it('cleans up uploaded object and rejects if actual completed size exceeds quota (anti-spoof)', async () => {
    const { service, videoRepo, storageMock, cacheService } = createQuotaService({
      usedBytes: 19 * GiB,
      plan: 'starter',
      completedSizeBytes: 2 * GiB,
    });

    await expect(
      service.completeUpload(TENANT_ID, VIDEO_ID, USER_ID, {
        parts: [{ partNumber: 1, etag: '"e1"' }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(storageMock.deletePrefix).toHaveBeenCalledWith(
      `tenants/${TENANT_ID}/videos/${VIDEO_ID}`,
    );
    expect(cacheService.del).toHaveBeenCalled();
    expect(videoRepo.deleteById).toHaveBeenCalledWith(TENANT_ID, VIDEO_ID);
  });

  it('blocks new uploads when a downgraded tenant is already over quota', async () => {
    const { service } = createQuotaService({
      usedBytes: 3 * GiB,
      plan: 'free',
    });

    let caught: any;
    try {
      await service.initiateUpload(TENANT_ID, USER_ID, {
        title: 'Blocked',
        fileName: 'blocked.mp4',
        contentType: 'video/mp4',
        sizeBytes: 10 * MiB,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ForbiddenException);
    expect(caught.getResponse()).toMatchObject({
      usedBytes: 3 * GiB,
      remainingBytes: 0,
      maxAllowedBytes: GiB,
    });
  });

  it('cleans up completed uploads exceeding VIDEO_MAX_UPLOAD_BYTES', async () => {
    const { service, videoRepo, storageMock } = createQuotaService({
      usedBytes: 0,
      plan: 'scale',
      completedSizeBytes: 6 * GiB,
    });

    await expect(
      service.completeUpload(TENANT_ID, VIDEO_ID, USER_ID, {
        parts: [{ partNumber: 1, etag: '"e1"' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storageMock.deletePrefix).toHaveBeenCalled();
    expect(videoRepo.deleteById).toHaveBeenCalled();
  });

  it('serializes concurrent initiateUpload calls per tenant so quota cannot race', async () => {
    let sumBytes = 19 * GiB;
    const { service, videoRepo } = createQuotaService({
      usedBytes: sumBytes,
      plan: 'starter',
    });
    videoRepo.sumStorageBytesByTenant = jest.fn(async () => sumBytes);
    videoRepo.create = jest.fn(async (doc: any) => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      sumBytes += Number(doc.source_size_bytes || 0);
      return { toObject: () => doc };
    });

    const results = await Promise.allSettled([
      service.initiateUpload(TENANT_ID, USER_ID, {
        title: 'Race A',
        fileName: 'a.mp4',
        contentType: 'video/mp4',
        sizeBytes: GiB,
      }),
      service.initiateUpload(TENANT_ID, USER_ID, {
        title: 'Race B',
        fileName: 'b.mp4',
        contentType: 'video/mp4',
        sizeBytes: GiB,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('signals cancellation via Redis key, Pub/Sub, and BullMQ before deleting storage', async () => {
    const order: string[] = [];
    const cacheService: any = {
      set: jest.fn(async () => {
        order.push('cache:set:cancel');
      }),
      publish: jest.fn(async () => {
        order.push('cache:publish:cancel');
        return true;
      }),
      del: jest.fn(async () => {
        order.push('cache:del:progress');
      }),
    };
    const videoRepo: any = {
      findById: jest.fn().mockResolvedValue({
        _id: VIDEO_ID,
        tenant_id: TENANT_ID,
        source_key: `tenants/${TENANT_ID}/videos/${VIDEO_ID}/source/vid.mp4`,
        processing_version: 2,
      }),
      deleteById: jest.fn(async () => {
        order.push('db:delete');
        return true;
      }),
    };
    const videoQueue: any = {
      cancelTranscodeJob: jest.fn(async () => {
        order.push('queue:cancel');
        return { removed: true };
      }),
    };
    const courseRepo: any = {
      findLessonsReferencingVideo: jest.fn().mockResolvedValue([]),
    };
    const storageMock: any = {
      deletePrefix: jest.fn(async () => {
        order.push('storage:deletePrefix');
      }),
    };

    const service = new VideoService(
      new ConfigService({}),
      videoRepo,
      videoQueue,
      { buildPlaybackDescriptor: jest.fn() } as any,
      courseRepo,
      storageMock,
      cacheService,
    );

    const res = await service.deleteVideo(TENANT_ID, VIDEO_ID, false);
    expect(res).toEqual({ deleted: true, referencedLessons: 0 });
    expect(cacheService.set).toHaveBeenCalledWith(
      `video:cancel:${TENANT_ID}:${VIDEO_ID}`,
      expect.objectContaining({ version: 2 }),
      3600,
    );
    expect(cacheService.publish).toHaveBeenCalledWith('video:cancel:events', {
      tenantId: TENANT_ID,
      videoId: VIDEO_ID,
      version: 2,
      reason: 'deleted',
    });
    expect(videoQueue.cancelTranscodeJob).toHaveBeenCalledWith(VIDEO_ID, 2);
    expect(order.indexOf('cache:set:cancel')).toBeLessThan(
      order.indexOf('storage:deletePrefix'),
    );
  });
});
