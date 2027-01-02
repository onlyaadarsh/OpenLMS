import { z } from 'zod';

export enum VideoProcessingStatus {
  PENDING_UPLOAD = 'pending_upload',
  QUEUED = 'queued',
  VALIDATING = 'validating',
  TRANSCODING = 'transcoding',
  PACKAGING = 'packaging',
  READY = 'ready',
  FAILED = 'failed',
  DELETED = 'deleted',
}

export enum VideoDeliveryMode {
  MANIFEST_REWRITE = 'manifest_rewrite',
  CDN_SIGNED_COOKIES = 'cdn_signed_cookies',
}

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/x-m4v',
  'application/mp4',
] as const;

export const VideoRenditionSchema = z.object({
  name: z.string().trim().min(1).max(32),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bandwidthBps: z.number().int().positive(),
  codecs: z.string().trim().min(1).max(120),
  playlistKey: z.string().trim().min(1).max(500),
  fileSizeBytes: z.number().int().min(0).default(0),
});

export const VideoCaptionTrackSchema = z.object({
  id: z.string().trim().min(1).max(80),
  language: z.string().trim().min(2).max(16),
  label: z.string().trim().min(1).max(80),
  format: z.literal('vtt').default('vtt'),
  assetKey: z.string().trim().min(1).max(500),
  signedUrl: z.string().trim().max(2000).optional(),
});

export const InitiateVideoUploadSchema = z.object({
  title: z.string().trim().min(1).max(200),
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().positive(),
});

export const RequestVideoPartUrlsSchema = z.object({
  partNumbers: z.array(z.number().int().min(1).max(10000)).min(1).max(100),
});

export const CompletedUploadPartSchema = z.object({
  partNumber: z.number().int().min(1).max(10000),
  etag: z.string().trim().min(1).max(256),
});

export const CompleteVideoUploadSchema = z.object({
  parts: z.array(CompletedUploadPartSchema).min(1),
});

export const UpdateVideoAssetSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

export type VideoRendition = z.infer<typeof VideoRenditionSchema>;
export type VideoCaptionTrack = z.infer<typeof VideoCaptionTrackSchema>;
export type InitiateVideoUploadInput = z.infer<typeof InitiateVideoUploadSchema>;
export type RequestVideoPartUrlsInput = z.infer<typeof RequestVideoPartUrlsSchema>;
export type CompletedUploadPart = z.infer<typeof CompletedUploadPartSchema>;
export type CompleteVideoUploadInput = z.infer<typeof CompleteVideoUploadSchema>;
export type UpdateVideoAssetInput = z.infer<typeof UpdateVideoAssetSchema>;

export interface VideoAssetSummary {
  id: string;
  tenantId: string;
  title: string;
  originalFileName: string;
  mimeType: string;
  sourceKey: string;
  sourceSizeBytes: number;
  hlsMasterKey?: string;
  posterKey?: string;
  thumbnailVttKey?: string;
  thumbnailSpriteKey?: string;
  durationSeconds: number;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  status: VideoProcessingStatus;
  progressPercent: number;
  processingStage?: string;
  errorMessage?: string;
  retryCount: number;
  processingVersion: number;
  renditions: VideoRendition[];
  captions: VideoCaptionTrack[];
  posterUrl?: string;
  hlsStreamUrl?: string;
  thumbnailVttUrl?: string;
  createdBy: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VideoUploadInitiationResult {
  video: VideoAssetSummary;
  uploadMode: 's3_multipart' | 'local_chunked';
  uploadId: string;
  partSizeBytes: number;
  totalParts: number;
}

export interface VideoTranscodeJobPayload {
  videoId: string;
  tenantId: string;
  sourceKey: string;
  version: number;
}

export interface VideoTranscodeLiveProgress {
  videoId: string;
  tenantId: string;
  processingVersion: number;
  status: VideoProcessingStatus;
  progressPercent: number;
  processingStage?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  errorMessage?: string;
  updatedAt: string;
}

export const VIDEO_CANCEL_CHANNEL = 'video:cancel:events';

export interface VideoCancelEvent {
  tenantId: string;
  videoId: string;
  version?: number;
  reason: 'deleted' | 'superseded';
}

export function buildVideoProgressCacheKey(
  tenantId: string,
  videoId: string,
): string {
  return `video:progress:${tenantId}:${videoId}`;
}

export function buildVideoProgressChannel(tenantId: string): string {
  return `video:progress:events:${tenantId}`;
}

export function buildVideoCancelKey(
  tenantId: string,
  videoId: string,
): string {
  return `video:cancel:${tenantId}:${videoId}`;
}
