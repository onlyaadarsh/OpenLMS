// src/payment/schemas/order.schema.ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { PaymentStatus } from 'src/types/payment/paymentType';

export type OrderDocument = Order & Document;

@Schema({ timestamps: true })
export class Order {
  @Prop({ required: true })
  userId: string;

  @Prop({ required: true })
  id: string;

  @Prop({ required: true })
  entity: string;

  @Prop({ required: true })
  amount: number;

  @Prop({ required: true })
  amount_paid: number;

  @Prop({ required: true })
  amount_due: number;

  @Prop({ required: true })
  currency: string;

  @Prop({ required: true })
  receipt: string;

  @Prop({ default: PaymentStatus.CREATED })
  status: string;

  @Prop({ required: true })
  attempts: number;

  @Prop({ type: [String], default: [] })
  notes: string[];

  @Prop({ default: false })
  wallet: boolean;

  @Prop({ required: true })
  created_at: number;

  @Prop()
  courseId?: string;

  @Prop()
  chapterId?: string;

  @Prop()
  paymentId?: string;

  @Prop()
  signature?: string;
}

export const OrderSchema = SchemaFactory.createForClass(Order);
