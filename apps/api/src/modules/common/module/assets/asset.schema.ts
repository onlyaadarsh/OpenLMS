import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { HydratedDocument } from 'mongoose';

export type AssetDocument = HydratedDocument<Asset>;

@Schema({ timestamps: true, collection: 'assets' })
export class Asset {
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

  @Prop({ required: true })
  key: string;

  @Prop({
    type: mongoose.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: string;
}
export const AssetSchema = SchemaFactory.createForClass(Asset);
