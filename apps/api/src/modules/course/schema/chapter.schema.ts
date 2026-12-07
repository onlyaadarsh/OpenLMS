import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { Document, HydratedDocument } from 'mongoose';
// Import the Course schema if it's defined in a separate file
import { Notes } from './note.schema';
import {
  ChapterStatus,
  ChapterType,
  CourseType,
} from 'src/types/course/CourseType';
import { Assignment } from './assignment.schema';
import { VideoModel } from './video.schema';

export type ChapterModal = HydratedDocument<Chapter>;

@Schema({ timestamps: true })
export class Chapter extends Document {
  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  description: string;

  @Prop({ required: false, enum: CourseType })
  course_type: CourseType;

  @Prop({ required: true, default: 0 })
  price: number;

  @Prop({ required: true, enum: ChapterStatus })
  status: ChapterStatus;

  @Prop({ required: false })
  sequence: number;

  @Prop({ required: false })
  progress: number;

  @Prop({ required: false, default: true })
  is_active: boolean;

  @Prop({ required: false, default: false })
  is_deleted: boolean;

  @Prop({ required: false, default: true })
  is_approved: boolean;

  @Prop({ type: [Notes] })
  notes: Notes[];

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'PracticeSet' })
  practice_set: string[];

  @Prop({ type: Assignment })
  assignment: Assignment[];

  @Prop({ type: Date, default: new Date() })
  release_date: Date;

  @Prop({ type: [VideoModel] })
  videos: VideoModel[];
}

export const ChapterSchema = SchemaFactory.createForClass(Chapter);
