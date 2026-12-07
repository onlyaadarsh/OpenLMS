import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type WalletDocument = HydratedDocument<Wallet>;

@Schema({ timestamps: true })
export class Wallet {
  @Prop({ required: true })
  userId: string;

  @Prop({ default: 0 })
  balance: number;

  @Prop({ default: 'INR' })
  currency?: string;
}

export const WalletSchema = SchemaFactory.createForClass(Wallet);
