import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { IsString, IsBoolean, IsUrl, IsDate, IsMongoId } from 'class-validator';

@Schema({ timestamps: true })
export class Assignment extends Document {
  @Prop({ required: true })
  @IsString()
  assignmentQuestion: string;

  @Prop({ required: true })
  @IsUrl()
  assignmentLink: string;

  @Prop()
  @IsString()
  assignmentTimeline: string;

  @Prop()
  @IsString()
  assignmentHints: string;

  @Prop({ required: true })
  @IsString()
  assignmentAnswer: string;

  @Prop({ required: true })
  @IsUrl()
  assetUrl: string;

  @Prop({ required: true })
  @IsDate()
  dueDate: Date;

  @Prop({ required: true })
  @IsBoolean()
  isPaid: boolean;

  @Prop({ type: String })
  @IsMongoId()
  chapterId: string;

  @Prop({ required: true })
  @IsBoolean()
  required: boolean;

  @Prop({ type: String })
  @IsMongoId()
  courseId: string;

  @Prop({ required: true })
  @IsBoolean()
  isCourseAssignment: boolean;
}

export const AssignmentSchema = SchemaFactory.createForClass(Assignment);
