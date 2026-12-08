import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { LessonContent, LessonResource, LessonType } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type LessonDocument = HydratedDocument<Lesson>;

@Schema({ timestamps: true, collection: 'lessons' })
export class Lesson {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'CourseModuleRecord',
    required: true,
    index: true,
  })
  module_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: Number, required: true, default: 0 })
  sequence: number;

  @Prop({
    type: String,
    enum: Object.values(LessonType),
    required: true,
  })
  type: LessonType;

  @Prop({ type: Number, default: 0, min: 0 })
  duration_seconds: number;

  @Prop({ type: Boolean, default: false })
  is_preview: boolean;

  @Prop({ type: Boolean, default: true })
  is_mandatory: boolean;

  @Prop({ type: Object, required: true })
  content: LessonContent;

  @Prop({ type: [Object], default: [] })
  resources: LessonResource[];
}

export const LessonSchema = SchemaFactory.createForClass(Lesson);
LessonSchema.plugin(tenantScopePlugin);
LessonSchema.index({ tenant_id: 1, course_id: 1, module_id: 1, sequence: 1 });
