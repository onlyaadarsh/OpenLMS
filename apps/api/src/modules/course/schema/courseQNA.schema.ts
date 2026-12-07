import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  IsString,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsDate,
  IsMongoId,
} from 'class-validator';

enum Type {
  Course = 'course',
  Chapter = 'chapter',
}

enum Visibility {
  Public = 'public',
}

enum DeletedBy {
  Admin = 'admin',
  User = 'user',
}

@Schema({ timestamps: true })
export class Qna extends Document {
  @Prop({ required: true })
  @IsString()
  question: string;

  @Prop({ required: true })
  @IsString()
  answer: string;

  @Prop()
  reply: string;

  @Prop({ required: true })
  @IsMongoId()
  userId: string;

  @Prop({ required: true, enum: Type })
  @IsEnum(Type)
  type: Type;

  @Prop({ required: true, default: Date.now })
  @IsDate()
  createdAt: Date;

  @Prop({ required: true, default: Date.now })
  @IsDate()
  updatedAt: Date;

  @Prop({ required: true })
  @IsBoolean()
  isUpdated: boolean;

  @Prop({ required: true })
  @IsBoolean()
  isDelete: boolean;

  @Prop({ required: true, enum: Visibility })
  @IsEnum(Visibility)
  visibility: Visibility;

  @Prop({ required: true })
  @IsNumber()
  rate: number;

  @Prop({ required: true })
  @IsNumber()
  like: number;

  @Prop({ required: true })
  @IsNumber()
  score: number;

  @Prop({ required: true })
  @IsBoolean()
  isFeature: boolean;

  @Prop({ required: true })
  @IsBoolean()
  adminLove: boolean;

  @Prop({ required: true })
  @IsBoolean()
  isModeratedByAdmin: boolean;

  @Prop({ enum: DeletedBy })
  @IsEnum(DeletedBy)
  deletedBy: DeletedBy;

  @Prop()
  @IsString()
  reason: string;
}

@Schema()
export class Reply extends Document {
  @Prop({ required: true })
  @IsString()
  reply: string;

  @Prop({ required: true })
  @IsMongoId()
  userId: string;

  @Prop({ required: true, default: Date.now })
  @IsDate()
  createdAt: Date;

  @Prop({ required: true, default: Date.now })
  @IsDate()
  updatedAt: Date;

  @Prop({ required: true })
  @IsBoolean()
  isUpdated: boolean;

  @Prop({ required: true })
  @IsBoolean()
  isDelete: boolean;

  @Prop({ required: true, enum: Visibility })
  @IsEnum(Visibility)
  visibility: Visibility;

  @Prop({ required: true })
  @IsNumber()
  rate: number;

  @Prop({ required: true })
  @IsNumber()
  like: number;

  @Prop({ required: true })
  @IsNumber()
  score: number;

  @Prop({ required: true })
  @IsBoolean()
  isFeature: boolean;

  @Prop({ required: true })
  @IsBoolean()
  adminLove: boolean;

  @Prop({ required: true })
  @IsBoolean()
  isModeratedByAdmin: boolean;

  @Prop({ enum: DeletedBy })
  @IsEnum(DeletedBy)
  deletedBy: DeletedBy;

  @Prop()
  @IsString()
  reason: string;
}

export const QnaSchema = SchemaFactory.createForClass(Qna);
export const ReplySchema = SchemaFactory.createForClass(Reply);
