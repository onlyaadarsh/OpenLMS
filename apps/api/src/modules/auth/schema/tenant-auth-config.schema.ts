import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type TenantAuthConfigDocument = HydratedDocument<TenantAuthConfig>;

@Schema({ timestamps: true, collection: 'tenant_auth_configs' })
export class TenantAuthConfig {
  @Prop({
    type: Types.ObjectId,
    ref: 'Tenant',
    required: true,
    unique: true,
    index: true,
  })
  tenant_id: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  google_enabled: boolean;

  @Prop({ type: String, trim: true })
  google_client_id?: string;

  @Prop({ type: String })
  google_client_secret_encrypted?: string;

  @Prop({ type: Boolean, default: true })
  google_allow_signup: boolean;
}

export const TenantAuthConfigSchema =
  SchemaFactory.createForClass(TenantAuthConfig);
