import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { DomainType, SslStatus } from '@openlms/types';

export type TenantDomainDocument = HydratedDocument<TenantDomain>;

@Schema({ timestamps: true, collection: 'tenant_domains' })
export class TenantDomain {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  })
  host: string;

  @Prop({
    type: String,
    enum: Object.values(DomainType),
    default: DomainType.SUBDOMAIN,
  })
  type: DomainType;

  @Prop({ type: Boolean, default: false })
  is_primary: boolean;

  @Prop({ type: String })
  verification_token?: string;

  @Prop({ type: Boolean, default: false })
  dns_verified: boolean;

  @Prop({
    type: String,
    enum: Object.values(SslStatus),
    default: SslStatus.PENDING,
  })
  ssl_status: SslStatus;
}

export const TenantDomainSchema = SchemaFactory.createForClass(TenantDomain);
