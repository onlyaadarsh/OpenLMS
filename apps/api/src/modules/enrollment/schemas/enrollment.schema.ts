import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { EnrollmentStatus } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type EnrollmentDocument = HydratedDocument<Enrollment>;

@Schema({ timestamps: true, collection: 'enrollments' })
export class Enrollment {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    index: true,
  })
  user_id: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(EnrollmentStatus),
    default: EnrollmentStatus.ACTIVE,
  })
  status: EnrollmentStatus;

  @Prop({ type: Types.ObjectId })
  order_id?: Types.ObjectId;

  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  progress_percent: number;

  @Prop({ type: Number, default: 0, min: 0 })
  completed_lessons_count: number;

  @Prop({ type: Date, default: () => new Date() })
  enrolled_at: Date;

  @Prop({ type: Date })
  completed_at?: Date;

  @Prop({ type: Date })
  last_accessed_at?: Date;
}

export const EnrollmentSchema = SchemaFactory.createForClass(Enrollment);
EnrollmentSchema.plugin(tenantScopePlugin);
EnrollmentSchema.index(
  { tenant_id: 1, course_id: 1, user_id: 1 },
  { unique: true },
);
