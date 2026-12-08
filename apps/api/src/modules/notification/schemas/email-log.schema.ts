import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { EmailTemplateType } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type EmailLogDocument = HydratedDocument<EmailLog>;

export enum EmailDeliveryStatus {
  SENT = 'sent',
  SIMULATED = 'simulated',
  FAILED = 'failed',
}

@Schema({ timestamps: true, collection: 'email_logs' })
export class EmailLog {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  recipient_email: string;

  @Prop({
    type: String,
    enum: Object.values(EmailTemplateType),
    required: true,
  })
  template_type: EmailTemplateType;

  @Prop({ type: String, required: true })
  subject: string;

  @Prop({
    type: String,
    enum: Object.values(EmailDeliveryStatus),
    required: true,
  })
  status: EmailDeliveryStatus;

  @Prop({ type: String })
  message_id?: string;

  @Prop({ type: String })
  preview_html?: string;

  @Prop({ type: String })
  error_message?: string;

  @Prop({ type: Object, default: {} })
  metadata: Record<string, unknown>;
}

export const EmailLogSchema = SchemaFactory.createForClass(EmailLog);

EmailLogSchema.index({ tenant_id: 1, createdAt: -1 });
EmailLogSchema.plugin(tenantScopePlugin);
