import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { CouponDiscountType } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type CouponDocument = HydratedDocument<Coupon>;

@Schema({ timestamps: true, collection: 'coupons' })
export class Coupon {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true, uppercase: true, trim: true })
  code: string;

  @Prop({
    type: String,
    enum: Object.values(CouponDiscountType),
    required: true,
  })
  discount_type: CouponDiscountType;

  @Prop({ type: Number, required: true, min: 0 })
  discount_value: number;

  @Prop({ type: String, uppercase: true, trim: true })
  currency?: string;

  @Prop({ type: Number, min: 1 })
  max_uses?: number;

  @Prop({ type: Number, default: 0, min: 0 })
  used_count: number;

  @Prop({ type: Date })
  expires_at?: Date;

  @Prop({ type: [Types.ObjectId], default: [] })
  applicable_course_ids: Types.ObjectId[];

  @Prop({ type: Boolean, default: true })
  active: boolean;
}

export const CouponSchema = SchemaFactory.createForClass(Coupon);

CouponSchema.index({ tenant_id: 1, code: 1 }, { unique: true });

CouponSchema.plugin(tenantScopePlugin);
