import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MonthlyStudentActivityDocument =
  HydratedDocument<MonthlyStudentActivity>;

@Schema({ timestamps: true, collection: 'monthly_student_activities' })
export class MonthlyStudentActivity {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  month_key: string;

  @Prop({ type: Types.ObjectId, ref: 'UserSchema', required: true })
  student_id: Types.ObjectId;
}

export const MonthlyStudentActivitySchema = SchemaFactory.createForClass(
  MonthlyStudentActivity,
);
MonthlyStudentActivitySchema.index(
  { tenant_id: 1, month_key: 1, student_id: 1 },
  { unique: true },
);
