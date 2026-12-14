import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  VideoCaptionTrack,
  VideoProcessingStatus,
  VideoRendition,
} from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type VideoAssetDocument = HydratedDocument<VideoAsset>;

@Schema({ timestamps: true, collection: 'video_assets' })
export class VideoAsset {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, required: true, trim: true })
  original_file_name: string;

  @Prop({ type: String, required: true, trim: true })
  mime_type: string;

  @Prop({ type: String, required: true, trim: true })
  source_key: string;

  @Prop({ type: Number, required: true, min: 0 })
  source_size_bytes: number;

  @Prop({ type: String })
  upload_id?: string;

  @Prop({ type: String, enum: ['s3_multipart', 'local_chunked'] })
  upload_mode?: 's3_multipart' | 'local_chunked';

  @Prop({ type: String })
  hls_master_key?: string;

  @Prop({ type: String })
  poster_key?: string;

  @Prop({ type: String })
  thumbnail_vtt_key?: string;

  @Prop({ type: String })
  thumbnail_sprite_key?: string;

  @Prop({ type: Number, default: 0, min: 0 })
  duration_seconds: number;

  @Prop({ type: Number })
  width?: number;

  @Prop({ type: Number })
  height?: number;

  @Prop({ type: Number })
  fps?: number;

  @Prop({ type: Boolean })
  has_audio?: boolean;

  @Prop({
    type: String,
    enum: Object.values(VideoProcessingStatus),
    default: VideoProcessingStatus.PENDING_UPLOAD,
    index: true,
  })
  status: VideoProcessingStatus;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  progress_percent: number;

  @Prop({ type: String })
  processing_stage?: string;

  @Prop({ type: String })
  error_message?: string;

  @Prop({ type: Number, default: 0, min: 0 })
  retry_count: number;

  @Prop({ type: Number, default: 1, min: 1 })
  processing_version: number;

  @Prop({ type: String })
  processing_job_id?: string;

  @Prop({ type: [Object], default: [] })
  renditions: VideoRendition[];

  @Prop({ type: [Object], default: [] })
  captions: VideoCaptionTrack[];

  @Prop({ type: Types.ObjectId, ref: 'UserSchema', required: true, index: true })
  created_by: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const VideoAssetSchema = SchemaFactory.createForClass(VideoAsset);
VideoAssetSchema.plugin(tenantScopePlugin);
VideoAssetSchema.index({ tenant_id: 1, status: 1, createdAt: -1 });
VideoAssetSchema.index({ tenant_id: 1, created_by: 1, createdAt: -1 });
VideoAssetSchema.index({ status: 1, updatedAt: 1 });
