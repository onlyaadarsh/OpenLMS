import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  CompletionRule,
  CourseAccessType,
  CoursePublishStatus,
} from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type CourseDocument = HydratedDocument<Course>;

@Schema({ timestamps: true, collection: 'courses' })
export class Course {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  slug: string;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, trim: true })
  subtitle?: string;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: String, default: 'General', trim: true })
  category: string;

  @Prop({ type: [String], default: [] })
  tags: string[];

  @Prop({ type: String, default: 'all_levels' })
  level: string;

  @Prop({ type: String, default: 'en' })
  language: string;

  @Prop({ type: [Types.ObjectId], ref: 'UserSchema', default: [] })
  instructor_ids: Types.ObjectId[];

  @Prop({ type: String, trim: true })
  thumbnail_url?: string;

  @Prop({ type: String, trim: true })
  promo_video_url?: string;

  @Prop({
    type: String,
    enum: Object.values(CourseAccessType),
    default: CourseAccessType.FREE,
  })
  access_type: CourseAccessType;

  @Prop({ type: Number, default: 0, min: 0 })
  price: number;

  @Prop({ type: String, default: 'USD', uppercase: true })
  currency: string;

  @Prop({ type: Object, default: {} })
  currency_prices: Record<string, number>;

  @Prop({
    type: String,
    enum: Object.values(CoursePublishStatus),
    default: CoursePublishStatus.DRAFT,
  })
  status: CoursePublishStatus;

  @Prop({
    type: String,
    enum: Object.values(CompletionRule),
    default: CompletionRule.ALL_LESSONS,
  })
  completion_rule: CompletionRule;

  @Prop({ type: Boolean, default: true })
  certificate_enabled: boolean;

  @Prop({ type: Number, default: 0 })
  total_enrollments: number;

  @Prop({ type: Number, default: 0 })
  total_lessons: number;

  @Prop({ type: Date, default: null, index: true })
  deleted_at?: Date | null;
}

export const CourseSchema = SchemaFactory.createForClass(Course);
CourseSchema.plugin(tenantScopePlugin);
CourseSchema.index({ tenant_id: 1, slug: 1 }, { unique: true });
CourseSchema.index({ tenant_id: 1, status: 1, category: 1 });
CourseSchema.index({ tenant_id: 1, deleted_at: 1, updatedAt: -1 });
