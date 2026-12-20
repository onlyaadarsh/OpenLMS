import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MonthlyStudentUsageDocument =
  HydratedDocument<MonthlyStudentUsage>;

@Schema({ timestamps: true, collection: 'monthly_student_usage' })
export class MonthlyStudentUsage {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  month_key: string;

  @Prop({ type: Number, default: 0 })
  active_students_used: number;

  @Prop({ type: Number, enum: [0, 80, 100], default: 0 })
  quota_warning_level: 0 | 80 | 100;

  @Prop({ type: Date })
  grace_period_ends_at?: Date;

  @Prop({ type: Date })
  notified_at_80?: Date;

  @Prop({ type: Date })
  notified_at_100?: Date;
}

export const MonthlyStudentUsageSchema =
  SchemaFactory.createForClass(MonthlyStudentUsage);
MonthlyStudentUsageSchema.index({ tenant_id: 1, month_key: 1 }, { unique: true });
