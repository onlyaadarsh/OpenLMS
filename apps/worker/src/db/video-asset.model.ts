import mongoose, { Schema, Types } from 'mongoose';
import { VideoProcessingStatus, type VideoRendition } from '@openlms/types';

export interface WorkerVideoAssetDoc {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  source_key: string;
  hls_master_key?: string;
  poster_key?: string;
  thumbnail_vtt_key?: string;
  thumbnail_sprite_key?: string;
  duration_seconds: number;
  width?: number;
  height?: number;
  fps?: number;
  has_audio?: boolean;
  status: VideoProcessingStatus;
  progress_percent: number;
  processing_stage?: string;
  error_message?: string;
  processing_version: number;
  renditions: VideoRendition[];
}

const WorkerVideoAssetSchema = new Schema<WorkerVideoAssetDoc>(
  {
    tenant_id: { type: Schema.Types.ObjectId, required: true, index: true },
    source_key: { type: String, required: true },
    hls_master_key: { type: String },
    poster_key: { type: String },
    thumbnail_vtt_key: { type: String },
    thumbnail_sprite_key: { type: String },
    duration_seconds: { type: Number, default: 0 },
    width: { type: Number },
    height: { type: Number },
    fps: { type: Number },
    has_audio: { type: Boolean },
    status: {
      type: String,
      enum: Object.values(VideoProcessingStatus),
      default: VideoProcessingStatus.PENDING_UPLOAD,
    },
    progress_percent: { type: Number, default: 0 },
    processing_stage: { type: String },
    error_message: { type: String },
    processing_version: { type: Number, default: 1 },
    renditions: { type: [Object], default: [] },
  },
  {
    timestamps: true,
    collection: 'video_assets',
    strict: false,
  },
);

export const WorkerVideoAssetModel =
  (mongoose.models.VideoAsset as mongoose.Model<WorkerVideoAssetDoc>) ||
  mongoose.model<WorkerVideoAssetDoc>('VideoAsset', WorkerVideoAssetSchema);
