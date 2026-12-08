import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AiOperationType, AiProviderId } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type AiUsageLogDocument = HydratedDocument<AiUsageLog>;

@Schema({ timestamps: true, collection: 'ai_usage_logs' })
export class AiUsageLog {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    index: true,
  })
  user_id: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(AiProviderId),
    required: true,
  })
  provider: AiProviderId;

  @Prop({ type: String, required: true })
  model: string;

  @Prop({
    type: String,
    enum: Object.values(AiOperationType),
    required: true,
  })
  operation: AiOperationType;

  @Prop({ type: Number, default: 0 })
  prompt_tokens: number;

  @Prop({ type: Number, default: 0 })
  completion_tokens: number;

  @Prop({ type: Number, default: 0 })
  total_tokens: number;

  @Prop({ type: String, enum: ['success', 'error'], default: 'success' })
  status: 'success' | 'error';

  @Prop({ type: Number, default: 0 })
  latency_ms: number;

  @Prop({ type: String })
  error_message?: string;
}

export const AiUsageLogSchema = SchemaFactory.createForClass(AiUsageLog);

AiUsageLogSchema.index({ tenant_id: 1, createdAt: -1 });
AiUsageLogSchema.plugin(tenantScopePlugin);
