import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ModuleStatus } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type CourseModuleDocument = HydratedDocument<CourseModuleRecord>;

@Schema({ timestamps: true, collection: 'course_modules' })
export class CourseModuleRecord {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  title: string;

  @Prop({ type: String, default: '' })
  description: string;

  @Prop({ type: Number, required: true, default: 0 })
  sequence: number;

  @Prop({
    type: String,
    enum: Object.values(ModuleStatus),
    default: ModuleStatus.UNLOCKED,
  })
  status: ModuleStatus;

  @Prop({ type: Number, min: 0 })
  drip_days?: number;

  @Prop({ type: Boolean, default: false })
  is_free_preview: boolean;
}

export const CourseModuleSchema =
  SchemaFactory.createForClass(CourseModuleRecord);
CourseModuleSchema.plugin(tenantScopePlugin);
CourseModuleSchema.index({ tenant_id: 1, course_id: 1, sequence: 1 });
