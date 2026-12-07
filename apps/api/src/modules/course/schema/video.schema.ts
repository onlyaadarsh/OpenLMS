import { Prop, raw, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { VideoType } from 'src/types/course/CourseType';
export type VideoModel = HydratedDocument<Video>;

@Schema({ timestamps: true, collection: 'video' })
export class Video {
  @Prop({ enum: VideoType })
  type: VideoType;

  @Prop({ required: true })
  original_url: string;

  @Prop(
    raw([
      {
        quality: String,
        url: String,
      },
    ]),
  )
  videos_url?: string[];
}

export const VideoModel = SchemaFactory.createForClass(Video);
