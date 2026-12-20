import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BillingCycle } from '@openlms/types';

export type TenantSubscriptionDocument = HydratedDocument<TenantSubscription>;

@Schema({ timestamps: true, collection: 'tenant_subscriptions' })
export class TenantSubscription {
  @Prop({
    type: Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    unique: true,
    index: true,
  })
  account_owner_id: Types.ObjectId;

  @Prop({ type: String, required: true, default: 'free', lowercase: true })
  plan_id: string;

  @Prop({ type: String, enum: ['monthly', 'annual'], default: 'monthly' })
  billing_cycle: BillingCycle;

  @Prop({
    type: String,
    enum: ['active', 'past_due', 'cancelled', 'expired'],
    default: 'active',
    index: true,
  })
  status: 'active' | 'past_due' | 'cancelled' | 'expired';

  @Prop({ type: Number, min: 0, default: 0 })
  extra_student_packs: number;

  @Prop({ type: Date })
  current_period_start?: Date;

  @Prop({ type: Date })
  current_period_end?: Date;

  @Prop({ type: Date })
  grace_period_ends_at?: Date;

  @Prop({ type: String })
  latest_order_id?: string;
}

export const TenantSubscriptionSchema =
  SchemaFactory.createForClass(TenantSubscription);
