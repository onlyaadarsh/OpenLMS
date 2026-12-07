import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  IsString,
  IsUrl,
  IsBoolean,
  IsEnum,
  IsArray,
  IsMongoId,
} from 'class-validator';
import { Platform } from 'src/types/course/CourseType';

@Schema({ timestamps: true })
export class Podcast extends Document {
  @Prop({ required: true })
  @IsString()
  podcastTitle: string;

  @Prop({ required: true })
  @IsString()
  podcastDescription: string;

  @Prop({ required: true })
  @IsUrl()
  podcastUrl: string;

  @Prop({ required: true })
  @IsBoolean()
  isPublic: boolean;

  @Prop({ required: true, enum: Platform })
  @IsEnum(Platform)
  platform: Platform;

  @Prop({ type: String })
  @IsMongoId()
  chapterId: string;

  @Prop({ required: true })
  @IsBoolean()
  partOfCourse: boolean;

  @Prop({ type: String })
  @IsMongoId()
  courseId: string;

  @Prop({ required: true })
  @IsBoolean()
  isPaid: boolean;

  @Prop({ required: true })
  @IsBoolean()
  isDraft: boolean;

  @Prop({ type: [String], required: true })
  @IsArray()
  @IsString({ each: true })
  podcastTopic: string[];

  @Prop({ required: true })
  @IsString()
  podcastGuestName: string;

  @Prop({ required: true })
  @IsString()
  podcastTimestamp: string;

  @Prop({ required: true })
  @IsString()
  podcastHost: string;
}

export const PodcastSchema = SchemaFactory.createForClass(Podcast);
