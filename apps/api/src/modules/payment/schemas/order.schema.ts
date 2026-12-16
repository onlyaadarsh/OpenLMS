import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { OrderState, PaymentEnvironment } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type OrderDocument = HydratedDocument<Order>;

@Schema({ timestamps: true, collection: 'orders' })
export class Order {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    index: true,
  })
  user_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  provider: string;

  @Prop({
    type: String,
    enum: Object.values(PaymentEnvironment),
    default: PaymentEnvironment.TEST,
  })
  environment: PaymentEnvironment;

  @Prop({ type: String, index: true, trim: true })
  provider_order_id?: string;

  @Prop({ type: String, trim: true })
  provider_payment_id?: string;

  @Prop({ type: String, trim: true })
  idempotency_key?: string;

  @Prop({ type: String, trim: true })
  invoice_number?: string;

  @Prop({ type: Number, required: true, min: 0 })
  subtotal_amount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  discount_amount: number;

  @Prop({ type: Number, default: 0, min: 0 })
  tax_amount: number;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: Number, required: true, min: 0 })
  amount_minor: number;

  @Prop({ type: String, required: true, uppercase: true, trim: true })
  currency: string;

  @Prop({
    type: String,
    enum: Object.values(OrderState),
    default: OrderState.CREATED,
    index: true,
  })
  status: OrderState;

  @Prop({ type: String, uppercase: true, trim: true })
  coupon_code?: string;

  @Prop({ type: Object, default: {} })
  billing_details: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, unknown>;

  @Prop({ type: String })
  failure_reason?: string;

  @Prop({ type: Date })
  paid_at?: Date;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ tenant_id: 1, user_id: 1, createdAt: -1 });
OrderSchema.index(
  { tenant_id: 1, provider: 1, idempotency_key: 1 },
  {
    unique: true,
    partialFilterExpression: {
      idempotency_key: { $type: 'string' },
    },
  },
);

OrderSchema.plugin(tenantScopePlugin);
