// src/common/pipes/validate-and-trim.pipe.ts

import {
  PipeTransform,
  Injectable,
  ArgumentMetadata,
  BadRequestException,
} from '@nestjs/common';

@Injectable()
export class ValidateAndTrimPipe implements PipeTransform<string, string> {
  transform(value: string, _metadata: ArgumentMetadata): string {
    if (
      !value ||
      value.trim() === '' ||
      value === 'undefined' ||
      value == 'null'
    ) {
      throw new BadRequestException('Id cannot be empty');
    }
    return value.trim();
  }
}
