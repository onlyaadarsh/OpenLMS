import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type TenantEmailConfigDocument = HydratedDocument<TenantEmailConfig>;

@Schema({ timestamps: true, collection: 'tenant_email_configs' })
export class TenantEmailConfig {
  @Prop({
    type: Types.ObjectId,
    ref: 'Tenant',
    required: true,
    unique: true,
    index: true,
  })
  tenant_id: Types.ObjectId;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  smtp_host: string;

  @Prop({ type: Number, required: true, default: 587 })
  smtp_port: number;

  @Prop({ type: Boolean, default: false })
  smtp_secure: boolean;

  @Prop({ type: String, required: true, trim: true })
  smtp_username: string;

  @Prop({ type: String, required: true })
  smtp_password_encrypted: string;

  @Prop({ type: String, required: true, trim: true })
  from_name: string;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  from_email: string;

  @Prop({ type: String, lowercase: true, trim: true })
  reply_to_email?: string;

  @Prop({ type: Date })
  last_verified_at?: Date;

  @Prop({ type: String, enum: ['verified', 'failed'] })
  last_test_status?: 'verified' | 'failed';

  @Prop({ type: String })
  last_test_error?: string;
}

export const TenantEmailConfigSchema =
  SchemaFactory.createForClass(TenantEmailConfig);
