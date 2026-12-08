import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import {
  TenantAccountType,
  TenantPlan,
  TenantSettings,
  TenantStatus,
} from '@openlms/types';

export type TenantDocument = HydratedDocument<Tenant>;

@Schema({ timestamps: true, collection: 'tenants' })
export class Tenant {
  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  slug: string;

  @Prop({ type: Types.ObjectId, ref: 'UserSchema', required: true, index: true })
  owner_user_id: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(TenantAccountType),
    default: TenantAccountType.INDIVIDUAL,
  })
  account_type: TenantAccountType;

  @Prop({
    type: String,
    enum: Object.values(TenantPlan),
    default: TenantPlan.FREE,
  })
  plan: TenantPlan;

  @Prop({
    type: String,
    enum: Object.values(TenantStatus),
    default: TenantStatus.ACTIVE,
  })
  status: TenantStatus;

  @Prop({ type: Types.ObjectId, ref: 'ThemeConfigRecord' })
  active_theme_id?: Types.ObjectId;

  @Prop({
    type: {
      allowSelfSignup: { type: Boolean, default: true },
      enableAi: { type: Boolean, default: false },
      defaultCurrency: { type: String, default: 'USD' },
      defaultLocale: { type: String, default: 'en' },
      supportedLocales: { type: [String], default: ['en'] },
    },
    default: {
      allowSelfSignup: true,
      enableAi: false,
      defaultCurrency: 'USD',
      defaultLocale: 'en',
      supportedLocales: ['en'],
    },
  })
  settings: TenantSettings;
}

export const TenantSchema = SchemaFactory.createForClass(Tenant);
