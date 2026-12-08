import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ApiKeyScope } from '@openlms/types';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type HeadlessApiKeyDocument = HydratedDocument<HeadlessApiKey>;

@Schema({ timestamps: true, collection: 'headless_api_keys' })
export class HeadlessApiKey {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name: string;

  @Prop({ type: String, required: true })
  key_prefix: string;

  @Prop({ type: String, required: true, unique: true, index: true })
  key_hash: string;

  @Prop({
    type: [String],
    enum: Object.values(ApiKeyScope),
    default: [ApiKeyScope.COURSES_READ],
  })
  scopes: ApiKeyScope[];

  @Prop({ type: Boolean, default: false })
  revoked: boolean;

  @Prop({ type: Date })
  expires_at?: Date;

  @Prop({ type: Date })
  last_used_at?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  created_by?: Types.ObjectId;
}

export const HeadlessApiKeySchema = SchemaFactory.createForClass(HeadlessApiKey);

HeadlessApiKeySchema.index({ tenant_id: 1, revoked: 1 });
HeadlessApiKeySchema.plugin(tenantScopePlugin);
