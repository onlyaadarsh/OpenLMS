import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { TenantEdgeHostingTarget } from '@openlms/types';

export type PlatformPlanDocument = HydratedDocument<PlatformPlanRecord>;

@Schema({ timestamps: true, collection: 'platform_plans' })
export class PlatformPlanRecord {
  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    index: true,
  })
  key: string;

  @Prop({ type: String, required: true, trim: true })
  label: string;

  @Prop({ type: String, required: true, trim: true })
  tagline: string;

  @Prop({ type: Number, required: true, default: 0, index: true })
  rank: number;

  @Prop({ type: String, trim: true })
  badge_text?: string;

  @Prop({ type: Boolean, default: false })
  is_default: boolean;

  @Prop({ type: Boolean, default: true, index: true })
  is_public: boolean;

  @Prop({ type: Boolean, default: true, index: true })
  is_active: boolean;

  @Prop({ type: Number, required: true, min: 0 })
  monthly_price_inr: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  annual_price_inr: number;

  @Prop({ type: Number, required: true, min: 0 })
  monthly_price_usd: number;

  @Prop({ type: Number, required: true, min: 1 })
  max_academies: number;

  @Prop({ type: Number, required: true, min: 1, default: 25 })
  max_active_students_per_month: number;

  @Prop({ type: Number, default: null })
  max_courses: number | null;

  @Prop({ type: Number, default: null })
  max_video_storage_bytes: number | null;

  @Prop({ type: Number, default: null })
  max_videos: number | null;

  @Prop({ type: Number, default: null })
  max_video_bytes: number | null;

  @Prop({ type: Boolean, default: false })
  custom_domains: boolean;

  @Prop({ type: Boolean, default: false })
  edge_hosting: boolean;

  @Prop({ type: Boolean, default: true })
  custom_auth_providers: boolean;

  @Prop({ type: Boolean, default: true })
  payment_gateways: boolean;

  @Prop({ type: Boolean, default: true })
  white_label_smtp: boolean;

  @Prop({ type: String, enum: ['vps', 'vercel'], default: 'vps' })
  hosting_target: TenantEdgeHostingTarget;

  @Prop({ type: [String], default: [] })
  features: string[];

  @Prop({ type: Object, default: {} })
  feature_flags: Record<string, boolean>;

  @Prop({
    type: String,
    enum: ['default', 'config_file'],
    default: 'default',
  })
  source: 'default' | 'config_file';

  @Prop({ type: Date })
  synced_at?: Date;
}

export const PlatformPlanRecordSchema =
  SchemaFactory.createForClass(PlatformPlanRecord);
