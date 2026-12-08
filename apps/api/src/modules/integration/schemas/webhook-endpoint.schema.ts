import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { WebhookEventType } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type WebhookEndpointDocument = HydratedDocument<WebhookEndpoint>;

@Schema({ timestamps: true, collection: 'webhook_endpoints' })
export class WebhookEndpoint {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true, trim: true })
  url: string;

  @Prop({
    type: [String],
    enum: Object.values(WebhookEventType),
    required: true,
    default: [],
  })
  events: WebhookEventType[];

  @Prop({ type: String, required: true })
  encrypted_secret: string;

  @Prop({ type: String, required: true })
  masked_secret: string;

  @Prop({ type: Boolean, default: true })
  enabled: boolean;

  @Prop({ type: String })
  description?: string;
}

export const WebhookEndpointSchema = SchemaFactory.createForClass(WebhookEndpoint);

WebhookEndpointSchema.index({ tenant_id: 1, enabled: 1 });
WebhookEndpointSchema.plugin(tenantScopePlugin);
