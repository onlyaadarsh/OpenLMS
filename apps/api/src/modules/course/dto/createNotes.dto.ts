import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import { AssetsType, NotesType } from 'src/types/notes/notesType.enum';

export class CreateNotesDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500, { message: 'title length is to long' })
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(3000, { message: 'description is to long' })
  description: string;

  @IsBoolean()
  active: boolean;

  @IsString()
  @IsOptional()
  image_url: string;

  @IsString()
  @IsOptional()
  pdf_url: string;

  @IsUrl()
  @IsOptional()
  link: string;

  @IsEnum(NotesType)
  type: NotesType;

  assets_type: AssetsType;
}
