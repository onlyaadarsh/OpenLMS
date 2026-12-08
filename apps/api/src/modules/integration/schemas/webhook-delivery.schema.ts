import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { WebhookDeliveryStatus, WebhookEventType } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type WebhookDeliveryDocument = HydratedDocument<WebhookDelivery>;

@Schema({ timestamps: true, collection: 'webhook_deliveries' })
export class WebhookDelivery {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'WebhookEndpoint', required: true, index: true })
  endpoint_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  endpoint_name: string;

  @Prop({ type: String, required: true })
  target_url: string;

  @Prop({ type: String, enum: Object.values(WebhookEventType), required: true })
  event: WebhookEventType;

  @Prop({ type: String, required: true })
  delivery_id: string;

  @Prop({
    type: String,
    enum: Object.values(WebhookDeliveryStatus),
    required: true,
  })
  status: WebhookDeliveryStatus;

  @Prop({ type: Number })
  http_status?: number;

  @Prop({ type: Number, default: 0 })
  latency_ms: number;

  @Prop({ type: String })
  payload_preview?: string;

  @Prop({ type: String })
  response_snippet?: string;

  @Prop({ type: String })
  error_message?: string;
}

export const WebhookDeliverySchema = SchemaFactory.createForClass(WebhookDelivery);

WebhookDeliverySchema.index({ tenant_id: 1, createdAt: -1 });
WebhookDeliverySchema.plugin(tenantScopePlugin);
