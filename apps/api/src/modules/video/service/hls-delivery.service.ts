import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import * as path from 'path';
import {
  VideoCaptionTrack,
  VideoDeliveryMode,
  VideoProcessingStatus,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import { VideoRepository } from '../repository/video.repository';

export interface PlaybackTokenPayload {
  sub: string;
  tid: string;
  vid: string;
  lid?: string;
  exp: number;
}

export interface StreamPlaybackDescriptor {
  videoAssetId: string;
  playbackStatus: VideoProcessingStatus;
  hlsStreamUrl?: string;
  posterSignedUrl?: string;
  thumbnailVttUrl?: string;
  captions?: VideoCaptionTrack[];
}

function assertSafeRelativeManifestPath(
  relPath: string,
  allowedRootDir: string,
): string {
  const cleanRel = (relPath || '').trim().replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..')) {
    throw new BadRequestException('Invalid manifest relative path');
  }
  const joined = path.posix.normalize(path.posix.join(allowedRootDir, cleanRel));
  if (!joined.startsWith(allowedRootDir + '/')) {
    throw new BadRequestException('Manifest path escapes video prefix');
  }
  return joined;
}

@Injectable()
export class HlsDeliveryService {
  private readonly signingSecret: string;
  private readonly deliveryMode: VideoDeliveryMode;
  private readonly cdnBaseUrl: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly videoRepository: VideoRepository,
    private readonly cacheService: CacheService,
    @Inject(StorageAdapter) private readonly storage: StorageAdapter,
  ) {
    this.signingSecret =
      this.configService.get<string>('HLS_STREAM_SIGNING_SECRET') ||
      this.configService.get<string>('JWT_SECRET_KEY') ||
      'default_jwt_secret_key';
    this.deliveryMode =
      (this.configService.get<string>('HLS_DELIVERY_MODE') as VideoDeliveryMode) ||
      VideoDeliveryMode.MANIFEST_REWRITE;
    this.cdnBaseUrl = (
      this.configService.get<string>('HLS_CDN_BASE_URL') || ''
    ).replace(/\/+$/, '');
  }

  mintPlaybackToken(params: {
    userId: string;
    tenantId: string;
    videoId: string;
    lessonId?: string;
    ttlSeconds?: number;
  }): string {
    const payload: PlaybackTokenPayload = {
      sub: params.userId,
      tid: params.tenantId,
      vid: params.videoId,
      ...(params.lessonId ? { lid: params.lessonId } : {}),
      exp: Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 7200),
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyPlaybackToken(token: string, expectedVideoId: string): PlaybackTokenPayload {
    const raw = (token || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new ForbiddenException('Missing or malformed playback token');
    }
    const [encoded, sig] = parts;
    const expectedSig = createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      throw new ForbiddenException('Invalid video playback signature');
    }

    let payload: PlaybackTokenPayload;
    try {
      payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as PlaybackTokenPayload;
    } catch {
      throw new ForbiddenException('Corrupt playback token payload');
    }

    if (
      !payload.exp ||
      Date.now() / 1000 > payload.exp ||
      !payload.tid ||
      payload.vid !== expectedVideoId
    ) {
      throw new ForbiddenException('Video playback token expired or invalid');
    }

    return payload;
  }

  async getCachedSignedDownloadUrl(
    key: string,
    cacheTtlSeconds = 1800,
    urlExpiresInSeconds = 3600,
  ): Promise<string> {
    const cacheKey = `video:signed-url:${Buffer.from(key, 'utf8').toString('base64url')}`;
    const resolved = await this.cacheService.getOrSet<string>(
      cacheKey,
      cacheTtlSeconds,
      () =>
        this.storage.getSignedDownloadUrl({
          key,
          expiresInSeconds: urlExpiresInSeconds,
        }),
    );
    return (
      resolved ??
      this.storage.getSignedDownloadUrl({
        key,
        expiresInSeconds: urlExpiresInSeconds,
      })
    );
  }

  async buildPlaybackDescriptor(params: {
    tenantId: string;
    video: Record<string, any>;
    actorId: string;
    lessonId?: string;
  }): Promise<StreamPlaybackDescriptor> {
    const videoId = String(params.video._id);
    const status = params.video.status as VideoProcessingStatus;
    const descriptor: StreamPlaybackDescriptor = {
      videoAssetId: videoId,
      playbackStatus: status,
    };

    if (params.video.poster_key) {
      descriptor.posterSignedUrl = await this.getCachedSignedDownloadUrl(
        params.video.poster_key,
      );
    }

    if (status !== VideoProcessingStatus.READY || !params.video.hls_master_key) {
      return descriptor;
    }

    const token = this.mintPlaybackToken({
      userId: params.actorId,
      tenantId: params.tenantId,
      videoId,
      lessonId: params.lessonId,
      ttlSeconds: 7200,
    });

    if (
      this.deliveryMode === VideoDeliveryMode.CDN_SIGNED_COOKIES &&
      this.cdnBaseUrl
    ) {
      descriptor.hlsStreamUrl = `${this.cdnBaseUrl}/${params.video.hls_master_key.replace(/^\/+/, '')}`;
    } else {
      descriptor.hlsStreamUrl = `/api/v1/videos/${encodeURIComponent(videoId)}/hls/master.m3u8?pt=${encodeURIComponent(token)}`;
    }

    if (params.video.thumbnail_vtt_key) {
      descriptor.thumbnailVttUrl = await this.getCachedSignedDownloadUrl(
        params.video.thumbnail_vtt_key,
      );
    }

    if (Array.isArray(params.video.captions) && params.video.captions.length > 0) {
      descriptor.captions = params.video.captions.map(
        (track: VideoCaptionTrack) => ({
          ...track,
          signedUrl: `/api/v1/videos/${encodeURIComponent(videoId)}/captions/${encodeURIComponent(track.id)}.vtt?pt=${encodeURIComponent(token)}`,
        }),
      );
    }

    return descriptor;
  }

  rewriteMasterPlaylistText(params: {
    manifestText: string;
    videoId: string;
    token: string;
  }): string {
    const lines = params.manifestText.split(/\r?\n/);
    const encodedToken = encodeURIComponent(params.token);
    const encodedVid = encodeURIComponent(params.videoId);

    return lines
      .map((rawLine) => {
        const line = rawLine.trim();
        if (!line) return rawLine;

        if (line.startsWith('#')) {
          // Rewrite inline URI="..." in #EXT-X-MEDIA or similar tags
          return rawLine.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
            const cleanUri = uri.trim();
            if (
              cleanUri.startsWith('http://') ||
              cleanUri.startsWith('https://')
            ) {
              return `URI="${cleanUri}"`;
            }
            return `URI="/api/v1/videos/${encodedVid}/hls/variant?path=${encodeURIComponent(cleanUri)}&pt=${encodedToken}"`;
          });
        }

        if (line.startsWith('http://') || line.startsWith('https://')) {
          return rawLine;
        }

        return `/api/v1/videos/${encodedVid}/hls/variant?path=${encodeURIComponent(line)}&pt=${encodedToken}`;
      })
      .join('\n');
  }

  async rewriteVariantPlaylistText(params: {
    manifestText: string;
    hlsMasterKey: string;
    variantRelativePath: string;
    segmentTtlSeconds?: number;
  }): Promise<string> {
    const masterDir = path.posix.dirname(params.hlsMasterKey);
    const variantFileKey = assertSafeRelativeManifestPath(
      params.variantRelativePath,
      masterDir,
    );
    const variantDir = path.posix.dirname(variantFileKey);

    const lines = params.manifestText.split(/\r?\n/);
    const keysToSign = new Set<string>();

    const collectSafeKey = (relativeOrUri: string): string | null => {
      const clean = relativeOrUri.trim();
      if (clean.startsWith('http://') || clean.startsWith('https://')) {
        return null;
      }
      const key = assertSafeRelativeManifestPath(clean, variantDir);
      keysToSign.add(key);
      return key;
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('#')) {
        const uriMatch = /URI="([^"]+)"/.exec(trimmed);
        if (uriMatch?.[1]) {
          collectSafeKey(uriMatch[1]);
        }
      } else {
        collectSafeKey(trimmed);
      }
    }

    const signedByKey = new Map<string, string>();
    const ttl = params.segmentTtlSeconds ?? 900;
    await Promise.all(
      Array.from(keysToSign).map(async (key) => {
        const signed = await this.storage.getSignedDownloadUrl({
          key,
          expiresInSeconds: ttl,
        });
        signedByKey.set(key, signed);
      }),
    );

    return lines
      .map((rawLine) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return rawLine;
        if (trimmed.startsWith('#')) {
          return rawLine.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
            const clean = uri.trim();
            if (clean.startsWith('http://') || clean.startsWith('https://')) {
              return `URI="${clean}"`;
            }
            const key = assertSafeRelativeManifestPath(clean, variantDir);
            return `URI="${signedByKey.get(key) || clean}"`;
          });
        }
        if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
          return rawLine;
        }
        const key = assertSafeRelativeManifestPath(trimmed, variantDir);
        return signedByKey.get(key) || rawLine;
      })
      .join('\n');
  }

  private async loadManifestTextCached(key: string): Promise<string> {
    if (!this.storage.getObjectText) {
      throw new BadRequestException('Storage adapter does not support reading manifests');
    }
    const cacheKey = `hls:manifest:${key}`;
    const cached = await this.cacheService.get<string>(cacheKey);
    if (cached) return cached;

    const text = await this.storage.getObjectText(key);
    await this.cacheService.set(cacheKey, text, 600);
    return text;
  }

  async getSignedMasterManifest(
    videoId: string,
    token: string,
  ): Promise<string> {
    const payload = this.verifyPlaybackToken(token, videoId);
    const video = await this.videoRepository.findByIdLean(payload.tid, videoId);
    if (
      !video ||
      video.status !== VideoProcessingStatus.READY ||
      !video.hls_master_key
    ) {
      throw new NotFoundException('HLS stream is not ready');
    }

    const masterText = await this.loadManifestTextCached(video.hls_master_key);
    return this.rewriteMasterPlaylistText({
      manifestText: masterText,
      videoId,
      token,
    });
  }

  async getSignedVariantManifest(
    videoId: string,
    variantRelativePath: string,
    token: string,
  ): Promise<string> {
    const payload = this.verifyPlaybackToken(token, videoId);
    const video = await this.videoRepository.findByIdLean(payload.tid, videoId);
    if (
      !video ||
      video.status !== VideoProcessingStatus.READY ||
      !video.hls_master_key
    ) {
      throw new NotFoundException('HLS variant stream is not ready');
    }

    const masterDir = path.posix.dirname(video.hls_master_key);
    const variantKey = assertSafeRelativeManifestPath(
      variantRelativePath,
      masterDir,
    );
    const variantText = await this.loadManifestTextCached(variantKey);

    return this.rewriteVariantPlaylistText({
      manifestText: variantText,
      hlsMasterKey: video.hls_master_key,
      variantRelativePath,
      segmentTtlSeconds: 900,
    });
  }

  async getSignedCaptionText(
    videoId: string,
    captionId: string,
    token: string,
  ): Promise<string> {
    const payload = this.verifyPlaybackToken(token, videoId);
    const video = await this.videoRepository.findByIdLean(payload.tid, videoId);
    if (!video || !Array.isArray(video.captions)) {
      throw new NotFoundException('Caption track not found');
    }

    const track = video.captions.find(
      (c: VideoCaptionTrack) => c.id === captionId,
    );
    if (!track || !this.storage.getObjectText) {
      throw new NotFoundException('Caption track not found');
    }

    return this.loadManifestTextCached(track.assetKey);
  }
}
