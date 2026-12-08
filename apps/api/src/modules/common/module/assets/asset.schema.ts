import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument, Types } from 'mongoose';
import { tenantScopePlugin } from 'src/db/plugins/tenant-scope.plugin';

export type AssetDocument = HydratedDocument<Asset>;

@Schema({ timestamps: true, collection: 'assets' })
export class Asset {
  @Prop({ type: Types.ObjectId, ref: 'Tenant', required: true, index: true })
  tenant_id: Types.ObjectId;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  url: string;

  @Prop({ required: true })
  storage: string;

  @Prop({ required: true })
  size: number;

  @Prop({ required: true })
  type: string;

  @Prop({ required: true, index: true })
  key: string;

  @Prop({
    type: mongoose.Types.ObjectId,
    ref: 'UserSchema',
    required: true,
    index: true,
  })
  userId: string;
}

export const AssetSchema = SchemaFactory.createForClass(Asset);
AssetSchema.plugin(tenantScopePlugin);
