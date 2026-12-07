import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsString,
  MinLength,
} from 'class-validator';
import { ChapterStatus, CourseType } from 'src/types/course/CourseType';

export class CreateChapterDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2, { message: 'Chapter title must be more then 2 character ' })
  title: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2, { message: 'Chapter title must be more then 2 character ' })
  description: string;

  @IsBoolean()
  paid: boolean;

  @IsNumber(
    { allowNaN: false, maxDecimalPlaces: 2 },
    { message: 'Price must be a number' },
  )
  price: number;

  @IsEnum(ChapterStatus, { message: 'status is not valid' })
  status: ChapterStatus;

  @IsNumber(
    { allowNaN: false, maxDecimalPlaces: 0 },
    { message: 'sequence must be a number' },
  )
  sequence: number;

  @IsNotEmpty()
  video_id: string;

  @IsEnum(CourseType, { message: 'course_type is not valid' })
  type: CourseType;
}
