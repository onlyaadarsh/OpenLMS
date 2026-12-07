import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { Chapter } from './chapter.schema';

import { Notes } from './note.schema';

export type CourseDocument = HydratedDocument<Course>;

@Schema({ timestamps: true })
export class Course {
  @Prop({ type: Types.ObjectId, ref: 'Creator', required: true, index: true })
  creator_id: Types.ObjectId;

  @Prop({ required: true, minlength: 2, maxlength: 500 })
  title: string;

  @Prop({ required: true, minlength: 5 })
  description: string;

  @Prop({ required: false })
  duration: string;

  @Prop({ type: Number, default: 0 })
  price: number;

  @Prop({ type: [String], default: [] }) // Modified this line
  tags: string[];

  @Prop({ required: false, max: 5, min: 0 })
  rating: number;

  @Prop({ required: false, default: false })
  published: boolean;

  @Prop({ required: false, default: true })
  draft: boolean;

  @Prop({ required: true, default: 0 })
  total_enrollments: number;

  @Prop({ type: Number, default: 0 })
  total_lessons: number;

  @Prop({ type: String, enum: ['free', 'paid'], default: 'free' })
  access_type: string;

  @Prop({ type: String, trim: true })
  thumbnail_url?: string;

  @Prop({
    type: [Chapter],
  })
  chapters: Chapter[];

  @Prop({ type: [Notes], select: 0 })
  notes: Notes[];
}

export const CourseSchema = SchemaFactory.createForClass(Course);
