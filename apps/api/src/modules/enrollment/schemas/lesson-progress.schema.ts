import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { LessonProgressStatus } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type LessonProgressDocument = HydratedDocument<LessonProgress>;

@Schema({ timestamps: true, collection: 'lesson_progress' })
export class LessonProgress {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'Enrollment',
    required: true,
    index: true,
  })
  enrollment_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    index: true,
  })
  user_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Lesson', required: true, index: true })
  lesson_id: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(LessonProgressStatus),
    default: LessonProgressStatus.NOT_STARTED,
  })
  status: LessonProgressStatus;

  @Prop({ type: Number, default: 0, min: 0 })
  watch_position_seconds: number;

  @Prop({ type: Number, min: 0, max: 100 })
  quiz_score?: number;

  @Prop({ type: String })
  assignment_submission_url?: string;

  @Prop({ type: String })
  code_submission?: string;

  @Prop({ type: String })
  code_language?: string;

  @Prop({ type: Number, min: 0 })
  passed_test_count?: number;

  @Prop({ type: Number, min: 0 })
  total_test_count?: number;

  @Prop({ type: Date })
  completed_at?: Date;
}

export const LessonProgressSchema =
  SchemaFactory.createForClass(LessonProgress);
LessonProgressSchema.plugin(tenantScopePlugin);
LessonProgressSchema.index(
  { tenant_id: 1, enrollment_id: 1, lesson_id: 1 },
  { unique: true },
);
