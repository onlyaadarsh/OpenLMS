import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  Length,
} from 'class-validator';

export class CreateCourseDto {
  @IsString()
  @IsNotEmpty()
  @Length(2, 260, {
    message: 'Course Title must be more then 2 char and less the 260 char',
  })
  title: string;

  @IsString()
  @IsNotEmpty()
  @Length(5, 2000, {
    message: 'Description is more then 5 char and less then 2000 char',
  })
  description: string;

  @IsNotEmpty()
  paid: boolean;

  @IsOptional()
  duration: string;

  @IsNotEmpty()
  @IsPositive()
  price: number;

  @IsPositive()
  rating: number;

  @IsNotEmpty()
  @IsString()
  thumbnail_url: string;

  @IsArray()
  @IsOptional()
  tags: string[];
}
