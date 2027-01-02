import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type PlatformSubscriptionOrderDocument =
  HydratedDocument<PlatformSubscriptionOrder>;

@Schema({ timestamps: true, collection: 'platform_subscription_orders' })
export class PlatformSubscriptionOrder {
  @Prop({ type: String, required: true, unique: true, index: true })
  order_id: string;

  @Prop({ type: Types.ObjectId, ref: 'Tenant', index: true })
  tenant_id?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'UserSchema', index: true })
  user_id?: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  })
  target_plan: string;

  @Prop({ type: String, enum: ['monthly', 'annual'], default: 'monthly' })
  billing_cycle: 'monthly' | 'annual';

  @Prop({ type: Number, min: 0, default: 0 })
  extra_student_packs: number;

  @Prop({ type: String })
  academy_name?: string;

  @Prop({ type: String, lowercase: true, trim: true })
  academy_slug?: string;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  customer_email: string;

  @Prop({ type: String })
  customer_name?: string;

  @Prop({ type: String, required: true })
  provider: string;

  @Prop({ type: String, index: true })
  provider_order_id?: string;

  @Prop({ type: String })
  provider_payment_id?: string;

  @Prop({ type: Number, required: true })
  amount: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  base_amount: number;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  gst_amount: number;

  @Prop({ type: Number, required: true })
  amount_minor: number;

  @Prop({ type: String, required: true, default: 'INR' })
  currency: string;

  @Prop({
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'pending',
    index: true,
  })
  status: 'pending' | 'completed' | 'failed';

  @Prop({ type: Date })
  completed_at?: Date;

  @Prop({ type: Boolean, default: false })
  provisioned: boolean;

  @Prop({ type: Date })
  welcome_email_sent_at?: Date;

  @Prop({ type: String })
  failure_reason?: string;
}

export const PlatformSubscriptionOrderSchema = SchemaFactory.createForClass(
  PlatformSubscriptionOrder,
);
