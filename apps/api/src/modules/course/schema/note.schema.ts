import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { IsBoolean, IsNumber, IsString, IsUrl } from 'class-validator';
import { AssetsType, NotesType } from 'src/types/notes/notesType.enum';

export type NotesSchema = Notes & Document;

@Schema({ timestamps: true, collection: 'note' })
export class Notes {
  @Prop({ required: true })
  @IsString()
  title: string;

  @Prop()
  @IsString()
  description: string;

  @Prop({ required: true })
  @IsBoolean()
  active: boolean;

  @Prop()
  @IsUrl()
  image_url: string;

  @Prop()
  @IsUrl()
  pdf_url: string;

  @Prop()
  @IsBoolean()
  is_downloaded?: boolean;

  @Prop({ default: true })
  private?: boolean;

  @Prop({ required: true })
  type: NotesType;

  @Prop()
  status?: string;

  @Prop({ required: false })
  links?: string;

  @Prop({ required: true, enum: AssetsType })
  assets_type: AssetsType;
}

export const NotesSchema = SchemaFactory.createForClass(Notes);
