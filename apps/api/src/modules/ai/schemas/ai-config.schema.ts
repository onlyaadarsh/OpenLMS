import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { AiProviderId } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type AiConfigDocument = HydratedDocument<AiConfig>;

export interface StoredAiProviderEntry {
  provider: AiProviderId;
  display_label: string;
  model: string;
  embedding_model?: string;
  base_url?: string;
  enabled: boolean;
  encrypted_api_key?: string;
}

@Schema({ timestamps: true, collection: 'ai_configs' })
export class AiConfig {
  @Prop({
    type: Types.ObjectId,
    ref: 'Tenant',
    required: true,
    unique: true,
    index: true,
  })
  tenant_id: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  enabled: boolean;

  @Prop({
    type: String,
    enum: Object.values(AiProviderId),
    default: AiProviderId.GEMINI,
  })
  active_provider: AiProviderId;

  @Prop({ type: Number, default: 500_000, min: 1000 })
  monthly_token_limit: number;

  @Prop({ type: Number, default: 30, min: 1 })
  rate_limit_per_minute: number;

  @Prop({ type: [Object], default: [] })
  providers: StoredAiProviderEntry[];
}

export const AiConfigSchema = SchemaFactory.createForClass(AiConfig);
AiConfigSchema.plugin(tenantScopePlugin);
