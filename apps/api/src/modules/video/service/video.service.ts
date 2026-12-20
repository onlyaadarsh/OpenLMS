import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import * as path from 'path';
import uniqid from 'uniqid';
import {
  ALLOWED_VIDEO_MIME_TYPES,
  buildVideoProgressCacheKey,
  buildVideoProgressChannel,
  CompleteVideoUploadInput,
  getPlanEntitlements,
  InitiateVideoUploadInput,
  PLANS,
  RequestVideoPartUrlsInput,
  UpdateVideoAssetInput,
  VideoAssetSummary,
  VideoCaptionTrack,
  VideoProcessingStatus,
  VideoTranscodeLiveProgress,
  VideoUploadInitiationResult,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import { CourseRepository } from 'src/modules/course/repository/course.repository';
import { PlanCatalogService } from 'src/modules/platform-plans/plan-catalog.service';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { VideoRepository } from '../repository/video.repository';
import { HlsDeliveryService } from './hls-delivery.service';
import { VideoQueueService } from './video-queue.service';

const ALLOWED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.m4v',
]);

function formatVideoSize(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  if (gb >= 1 && Number.isInteger(gb)) return `${gb} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

@Injectable()
export class VideoService {
  private readonly maxUploadBytes: number;
  private readonly partSizeBytes: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly videoRepository: VideoRepository,
    private readonly videoQueue: VideoQueueService,
    private readonly hlsDelivery: HlsDeliveryService,
    private readonly courseRepository: CourseRepository,
    @Inject(StorageAdapter) private readonly storage: StorageAdapter,
    @Optional() private readonly cacheService?: CacheService,
    @Optional() private readonly tenantRepository?: TenantRepository,
    @Optional() private readonly planCatalogService?: PlanCatalogService,
  ) {
    this.maxUploadBytes = Number(
      this.configService.get<number>('VIDEO_MAX_UPLOAD_BYTES') ||
        5 * 1024 * 1024 * 1024,
    );
    this.partSizeBytes = Number(
      this.configService.get<number>('VIDEO_PART_SIZE_BYTES') ||
        8 * 1024 * 1024,
    );
  }

  private assertSupportedVideoFile(
    fileName: string,
    contentType: string,
    sizeBytes: number,
  ): void {
    const ext = path.extname(fileName).toLowerCase();
    const mimeOk = (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(
      contentType.toLowerCase(),
    );
    const extOk = ALLOWED_VIDEO_EXTENSIONS.has(ext);
    if (!mimeOk && !(contentType === 'application/octet-stream' && extOk)) {
      throw new BadRequestException(
        'Unsupported video format. Upload MP4, MOV, WebM, M4V, or MKV files.',
      );
    }
    if (sizeBytes > this.maxUploadBytes) {
      const maxGb = Math.round((this.maxUploadBytes / 1024 / 1024 / 1024) * 10) / 10;
      throw new BadRequestException(
        `Video size exceeds the maximum limit (${maxGb} GB).`,
      );
    }
  }

  async toSummary(
    tenantId: string,
    doc: Record<string, any>,
    actorId?: string,
  ): Promise<VideoAssetSummary> {
    const id = String(doc._id);
    const summary: VideoAssetSummary = {
      id,
      tenantId: String(doc.tenant_id),
      title: doc.title,
      originalFileName: doc.original_file_name,
      mimeType: doc.mime_type,
      sourceKey: doc.source_key,
      sourceSizeBytes: Number(doc.source_size_bytes || 0),
      hlsMasterKey: doc.hls_master_key,
      posterKey: doc.poster_key,
      thumbnailVttKey: doc.thumbnail_vtt_key,
      thumbnailSpriteKey: doc.thumbnail_sprite_key,
      durationSeconds: Number(doc.duration_seconds || 0),
      width: doc.width,
      height: doc.height,
      fps: doc.fps,
      hasAudio: doc.has_audio,
      status: doc.status as VideoProcessingStatus,
      progressPercent: Number(doc.progress_percent || 0),
      processingStage: doc.processing_stage,
      errorMessage: doc.error_message,
      retryCount: Number(doc.retry_count || 0),
      processingVersion: Number(doc.processing_version || 1),
      renditions: Array.isArray(doc.renditions) ? doc.renditions : [],
      captions: Array.isArray(doc.captions) ? doc.captions : [],
      createdBy: String(doc.created_by),
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : undefined,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : undefined,
    };

    const isTerminal =
      summary.status === VideoProcessingStatus.READY ||
      summary.status === VideoProcessingStatus.FAILED ||
      summary.status === VideoProcessingStatus.DELETED;

    if (!isTerminal && this.cacheService) {
      const live = await this.cacheService.get<VideoTranscodeLiveProgress>(
        buildVideoProgressCacheKey(tenantId, id),
      );
      if (live && live.processingVersion === summary.processingVersion) {
        summary.status = live.status;
        summary.progressPercent = Number(live.progressPercent || 0);
        if (live.processingStage !== undefined) {
          summary.processingStage = live.processingStage;
        }
        if (live.durationSeconds !== undefined) {
          summary.durationSeconds = live.durationSeconds;
        }
        if (live.width !== undefined) summary.width = live.width;
        if (live.height !== undefined) summary.height = live.height;
        if (live.fps !== undefined) summary.fps = live.fps;
        if (live.hasAudio !== undefined) summary.hasAudio = live.hasAudio;
        if (live.errorMessage !== undefined) {
          summary.errorMessage = live.errorMessage;
        }
        if (live.updatedAt) {
          summary.updatedAt = live.updatedAt;
        }
      }
    }

    if (actorId) {
      const playback = await this.hlsDelivery.buildPlaybackDescriptor({
        tenantId,
        video: doc,
        actorId,
      });
      summary.posterUrl = playback.posterSignedUrl;
      summary.hlsStreamUrl = playback.hlsStreamUrl;
      summary.thumbnailVttUrl = playback.thumbnailVttUrl;
      if (playback.captions) {
        summary.captions = playback.captions;
      }
    } else if (doc.poster_key) {
      summary.posterUrl = await this.hlsDelivery.getCachedSignedDownloadUrl(
        doc.poster_key,
      );
    }

    return summary;
  }

  async initiateUpload(
    tenantId: string,
    userId: string,
    input: InitiateVideoUploadInput,
  ): Promise<VideoUploadInitiationResult> {
    this.assertSupportedVideoFile(
      input.fileName,
      input.contentType,
      input.sizeBytes,
    );

    const rawFlag =
      this.configService.get<string>('SAAS_PLANS_ENABLED') ??
      process.env.SAAS_PLANS_ENABLED;
    const saasPlansEnabled =
      rawFlag !== undefined && rawFlag !== ''
        ? String(rawFlag).toLowerCase() === 'true'
        : process.env.NODE_ENV === 'test';

    if (saasPlansEnabled && this.tenantRepository) {
      const tenant = await this.tenantRepository.findByIdLean(tenantId);
      const entitlements = this.planCatalogService
        ? await this.planCatalogService.getPlanEntitlements(tenant?.plan)
        : getPlanEntitlements(tenant?.plan);
      if (input.sizeBytes > entitlements.maxVideoFileSizeBytes) {
        const nextPlan = Object.values(PLANS)
          .filter(
            (plan) =>
              plan.rank > entitlements.rank &&
              plan.maxVideoFileSizeBytes >
                entitlements.maxVideoFileSizeBytes,
          )
          .sort((a, b) => a.rank - b.rank)[0];
        const upgradeMessage = nextPlan
          ? ` or upgrade to ${nextPlan.label} for up to ${formatVideoSize(nextPlan.maxVideoFileSizeBytes)} per video`
          : '';
        throw new ForbiddenException({
          message: `Your ${entitlements.label} plan allows videos up to ${formatVideoSize(entitlements.maxVideoFileSizeBytes)} each. Please compress this video, use an unlisted YouTube link${upgradeMessage}.`,
          code: 'PLAN_LIMIT_REACHED',
          limitType: 'video_size',
          plan: entitlements.plan,
          maxAllowedBytes: entitlements.maxVideoFileSizeBytes,
        });
      }
      if (
        entitlements.maxHostedVideosPerAcademy !== null &&
        typeof this.videoRepository.countByTenant === 'function'
      ) {
        const currentVideos = await this.videoRepository.countByTenant(tenantId);
        if (currentVideos >= entitlements.maxHostedVideosPerAcademy) {
          throw new ForbiddenException({
            message: `Hosted video limit reached (${currentVideos}/${entitlements.maxHostedVideosPerAcademy}) on your ${entitlements.label} plan. Upgrade your plan to upload more videos.`,
            code: 'PLAN_LIMIT_REACHED',
            limitType: 'videos',
            plan: entitlements.plan,
            currentCount: currentVideos,
            maxAllowed: entitlements.maxHostedVideosPerAcademy,
          });
        }
      }
    }

    if (!this.storage.initiateMultipartUpload) {
      throw new BadRequestException(
        'Configured storage adapter does not support multipart video upload',
      );
    }

    const videoId = new Types.ObjectId();
    const sourceKey = this.storage.buildTenantKey(
      tenantId,
      `videos/${videoId.toHexString()}/source`,
      input.fileName,
    );

    const initiated = await this.storage.initiateMultipartUpload({
      key: sourceKey,
      contentType: input.contentType,
    });

    const created = await this.videoRepository.create({
      _id: videoId,
      tenant_id: new Types.ObjectId(tenantId),
      title: input.title,
      original_file_name: input.fileName,
      mime_type: input.contentType,
      source_key: initiated.key,
      source_size_bytes: input.sizeBytes,
      upload_id: initiated.uploadId,
      upload_mode: initiated.uploadMode,
      status: VideoProcessingStatus.PENDING_UPLOAD,
      progress_percent: 0,
      processing_stage: 'Awaiting video upload chunks',
      processing_version: 1,
      created_by: new Types.ObjectId(userId),
    });

    const totalParts = Math.max(
      1,
      Math.ceil(input.sizeBytes / this.partSizeBytes),
    );

    return {
      video: await this.toSummary(tenantId, created.toObject()),
      uploadMode: initiated.uploadMode,
      uploadId: initiated.uploadId,
      partSizeBytes: this.partSizeBytes,
      totalParts,
    };
  }

  async getUploadPartUrls(
    tenantId: string,
    videoId: string,
    input: RequestVideoPartUrlsInput,
  ) {
    const video = await this.videoRepository.findById(tenantId, videoId);
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }
    if (
      video.status !== VideoProcessingStatus.PENDING_UPLOAD ||
      !video.upload_id
    ) {
      throw new BadRequestException(
        'Video upload session is not in pending_upload state',
      );
    }
    if (!this.storage.getSignedMultipartPartUrl) {
      throw new BadRequestException('Multipart signing is unavailable');
    }

    const urls = await Promise.all(
      input.partNumbers.map((partNumber) =>
        this.storage.getSignedMultipartPartUrl!({
          key: video.source_key,
          uploadId: video.upload_id!,
          partNumber,
          expiresInSeconds: 1800,
        }),
      ),
    );

    return {
      videoId,
      uploadId: video.upload_id,
      parts: urls,
    };
  }

  async completeUpload(
    tenantId: string,
    videoId: string,
    actorId: string,
    input: CompleteVideoUploadInput,
  ): Promise<VideoAssetSummary> {
    const video = await this.videoRepository.findById(tenantId, videoId);
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }
    if (
      video.status !== VideoProcessingStatus.PENDING_UPLOAD ||
      !video.upload_id
    ) {
      throw new BadRequestException(
        'Video upload session is already completed or cancelled',
      );
    }
    if (!this.storage.completeMultipartUpload) {
      throw new BadRequestException('Multipart completion is unavailable');
    }

    const completed = await this.storage.completeMultipartUpload({
      key: video.source_key,
      uploadId: video.upload_id,
      parts: input.parts,
    });

    const version = Number(video.processing_version || 1);
    const { queued, jobId } = await this.videoQueue.enqueueTranscode({
      videoId,
      tenantId,
      sourceKey: completed.key,
      version,
    });

    await this.cacheService?.del(buildVideoProgressCacheKey(tenantId, videoId));

    const updated = await this.videoRepository.updateById(tenantId, videoId, {
      source_size_bytes: completed.sizeBytes,
      status: VideoProcessingStatus.QUEUED,
      progress_percent: 2,
      processing_stage: queued
        ? 'Queued for adaptive HLS transcoding'
        : 'Uploaded — waiting for REDIS_URL worker queue configuration',
      processing_job_id: jobId,
      upload_id: undefined,
      error_message: undefined,
    });

    return this.toSummary(tenantId, updated!.toObject(), actorId);
  }

  async abortUpload(tenantId: string, videoId: string): Promise<{ aborted: true }> {
    const video = await this.videoRepository.findById(tenantId, videoId);
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }
    if (video.upload_id && this.storage.abortMultipartUpload) {
      await this.storage
        .abortMultipartUpload({
          key: video.source_key,
          uploadId: video.upload_id,
        })
        .catch(() => {});
    }
    await this.cacheService?.del(buildVideoProgressCacheKey(tenantId, videoId));
    await this.videoRepository.deleteById(tenantId, videoId);
    return { aborted: true };
  }

  async listVideos(
    tenantId: string,
    actorId: string,
    query: { status?: string; search?: string; limit?: number } = {},
  ): Promise<VideoAssetSummary[]> {
    const rows = await this.videoRepository.listByTenant(tenantId, query);
    return Promise.all(
      rows.map((doc) => this.toSummary(tenantId, doc, actorId)),
    );
  }

  async getVideoById(
    tenantId: string,
    videoId: string,
    actorId: string,
  ): Promise<VideoAssetSummary> {
    const doc = await this.videoRepository.findByIdLean(tenantId, videoId);
    if (!doc) {
      throw new NotFoundException('Video asset not found');
    }
    return this.toSummary(tenantId, doc, actorId);
  }

  async getProgressSnapshots(
    tenantId: string,
    videoIds: string[],
  ): Promise<VideoTranscodeLiveProgress[]> {
    const cleanIds = Array.from(
      new Set(
        videoIds
          .map((id) => id.trim())
          .filter((id) => Boolean(id) && Types.ObjectId.isValid(id)),
      ),
    ).slice(0, 50);

    if (cleanIds.length === 0) return [];

    const byId = new Map<string, VideoTranscodeLiveProgress>();
    const missingIds: string[] = [];

    if (this.cacheService) {
      const liveEntries = await Promise.all(
        cleanIds.map(async (id) => ({
          id,
          live: await this.cacheService!.get<VideoTranscodeLiveProgress>(
            buildVideoProgressCacheKey(tenantId, id),
          ),
        })),
      );
      for (const entry of liveEntries) {
        if (entry.live) {
          byId.set(entry.id, entry.live);
        } else {
          missingIds.push(entry.id);
        }
      }
    } else {
      missingIds.push(...cleanIds);
    }

    if (missingIds.length > 0) {
      const docs = await this.videoRepository.findManyByIdsLean(
        tenantId,
        missingIds,
      );
      for (const doc of docs) {
        const id = String(doc._id);
        byId.set(id, {
          videoId: id,
          tenantId: String(doc.tenant_id),
          processingVersion: Number(doc.processing_version || 1),
          status: doc.status as VideoProcessingStatus,
          progressPercent: Number(doc.progress_percent || 0),
          processingStage: doc.processing_stage,
          durationSeconds: doc.duration_seconds,
          width: doc.width,
          height: doc.height,
          fps: doc.fps,
          hasAudio: doc.has_audio,
          errorMessage: doc.error_message,
          updatedAt: doc.updatedAt
            ? new Date(doc.updatedAt).toISOString()
            : new Date().toISOString(),
        });
      }
    }

    return cleanIds
      .map((id) => byId.get(id))
      .filter((item): item is VideoTranscodeLiveProgress => Boolean(item));
  }

  async subscribeProgressEvents(
    tenantId: string,
    onProgress: (event: VideoTranscodeLiveProgress) => void,
  ): Promise<{ isRealtime: boolean; unsubscribe: () => Promise<void> }> {
    if (!this.cacheService?.isRedisReady()) {
      return {
        isRealtime: false,
        unsubscribe: async () => undefined,
      };
    }

    const unsubscribe = await this.cacheService.subscribe(
      buildVideoProgressChannel(tenantId),
      (raw) => {
        try {
          const parsed = JSON.parse(raw) as VideoTranscodeLiveProgress;
          if (parsed && parsed.videoId) {
            onProgress(parsed);
          }
        } catch {
          // ignore malformed Pub/Sub frames
        }
      },
    );

    if (!unsubscribe) {
      return {
        isRealtime: false,
        unsubscribe: async () => undefined,
      };
    }

    return { isRealtime: true, unsubscribe };
  }

  async updateVideo(
    tenantId: string,
    videoId: string,
    actorId: string,
    input: UpdateVideoAssetInput,
  ): Promise<VideoAssetSummary> {
    const updated = await this.videoRepository.updateById(tenantId, videoId, {
      title: input.title,
    });
    if (!updated) {
      throw new NotFoundException('Video asset not found');
    }
    return this.toSummary(tenantId, updated.toObject(), actorId);
  }

  async retryProcessing(
    tenantId: string,
    videoId: string,
    actorId: string,
  ): Promise<VideoAssetSummary> {
    const video = await this.videoRepository.findById(tenantId, videoId);
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }
    if (video.status === VideoProcessingStatus.PENDING_UPLOAD) {
      throw new BadRequestException(
        'Cannot process video before its source upload finishes',
      );
    }

    const nextVersion = Number(video.processing_version || 1) + 1;
    const { jobId } = await this.videoQueue.enqueueTranscode({
      videoId,
      tenantId,
      sourceKey: video.source_key,
      version: nextVersion,
    });

    await this.cacheService?.del(buildVideoProgressCacheKey(tenantId, videoId));

    const updated = await this.videoRepository.updateById(tenantId, videoId, {
      status: VideoProcessingStatus.QUEUED,
      progress_percent: 2,
      processing_stage: 'Re-queued for adaptive HLS transcoding',
      processing_version: nextVersion,
      processing_job_id: jobId,
      retry_count: Number(video.retry_count || 0) + 1,
      error_message: undefined,
    });

    return this.toSummary(tenantId, updated!.toObject(), actorId);
  }

  async attachCaptionTrack(
    tenantId: string,
    videoId: string,
    actorId: string,
    params: {
      language: string;
      label: string;
      fileName: string;
      buffer: Buffer;
    },
  ): Promise<VideoAssetSummary> {
    const video = await this.videoRepository.findById(tenantId, videoId);
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }
    if (params.buffer.byteLength > 2 * 1024 * 1024) {
      throw new BadRequestException('Caption file must be 2 MB or smaller');
    }

    const cleanLang = params.language
      .toLowerCase()
      .replace(/[^a-z-]/g, '')
      .slice(0, 12);
    if (!cleanLang) {
      throw new BadRequestException('Valid language code is required (e.g. en)');
    }

    const trackId = `cap-${cleanLang}-${uniqid()}`;
    const captionKey = this.storage.buildTenantKey(
      tenantId,
      `videos/${videoId}/captions`,
      `${cleanLang}.vtt`,
    );

    await this.storage.uploadBuffer({
      key: captionKey,
      buffer: params.buffer,
      contentType: 'text/vtt; charset=utf-8',
      optimizeImage: false,
      cacheControl: 'private, max-age=3600',
    });

    const nextTrack: VideoCaptionTrack = {
      id: trackId,
      language: cleanLang,
      label: params.label.trim() || cleanLang.toUpperCase(),
      format: 'vtt',
      assetKey: captionKey,
    };

    const existingCaptions = Array.isArray(video.captions)
      ? video.captions.filter((c) => c.language !== cleanLang)
      : [];
    const updated = await this.videoRepository.updateById(tenantId, videoId, {
      captions: [...existingCaptions, nextTrack],
    });

    return this.toSummary(tenantId, updated!.toObject(), actorId);
  }

  async deleteVideo(
    tenantId: string,
    videoId: string,
    force = false,
  ): Promise<{ deleted: true; referencedLessons: number }> {
    const video = await this.videoRepository.findById(tenantId, videoId);
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }

    const refs = await this.courseRepository.findLessonsReferencingVideo(
      tenantId,
      videoId,
    );
    if (refs.length > 0 && !force) {
      throw new ConflictException(
        `This video is still used by ${refs.length} course lesson(s). Detach it first or pass force=true to delete anyway.`,
      );
    }

    if (video.upload_id && this.storage.abortMultipartUpload) {
      await this.storage
        .abortMultipartUpload({
          key: video.source_key,
          uploadId: video.upload_id,
        })
        .catch(() => {});
    }

    if (this.storage.deletePrefix) {
      await this.storage
        .deletePrefix(`tenants/${tenantId}/videos/${videoId}`)
        .catch(() => {});
    } else {
      await this.storage.deleteFile(video.source_key).catch(() => {});
    }

    await this.cacheService?.del(buildVideoProgressCacheKey(tenantId, videoId));
    await this.videoRepository.deleteById(tenantId, videoId);
    return { deleted: true, referencedLessons: refs.length };
  }

  async sweepStalePendingUploads(maxAgeHours = 24): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeHours * 3600 * 1000);
    const stale = await this.videoRepository.findStalePendingUploads(cutoff);
    let cleaned = 0;
    for (const item of stale) {
      if (item.upload_id && this.storage.abortMultipartUpload) {
        await this.storage
          .abortMultipartUpload({
            key: item.source_key,
            uploadId: item.upload_id,
          })
          .catch(() => {});
      }
      await this.videoRepository.deleteById(
        String(item.tenant_id),
        String(item._id),
      );
      cleaned += 1;
    }
    return cleaned;
  }
}
