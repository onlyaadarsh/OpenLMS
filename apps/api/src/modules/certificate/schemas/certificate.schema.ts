import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type { CertificateTemplateConfig } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type CertificateDocument = HydratedDocument<Certificate>;

@Schema({ timestamps: true, collection: 'certificates' })
export class Certificate {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Course', required: true, index: true })
  course_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    index: true,
  })
  user_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Enrollment', required: true })
  enrollment_id: Types.ObjectId;

  @Prop({
    type: String,
    required: true,
    unique: true,
    uppercase: true,
    trim: true,
    index: true,
  })
  credential_id: string;

  @Prop({ type: String, required: true, trim: true })
  recipient_name: string;

  @Prop({ type: String, required: true, trim: true })
  course_title: string;

  @Prop({ type: Date, required: true, default: () => new Date() })
  issued_at: Date;

  @Prop({ type: String })
  pdf_asset_key?: string;

  @Prop({ type: Object, required: true })
  template_snapshot: CertificateTemplateConfig;

  @Prop({ type: Boolean, default: false })
  revoked: boolean;

  @Prop({ type: String })
  revoked_reason?: string;
}

export const CertificateSchema = SchemaFactory.createForClass(Certificate);

CertificateSchema.index(
  { tenant_id: 1, enrollment_id: 1 },
  { unique: true },
);
CertificateSchema.index({ tenant_id: 1, user_id: 1, issued_at: -1 });
CertificateSchema.plugin(tenantScopePlugin);
