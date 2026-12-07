import {
  PipeTransform,
  Injectable,
  ArgumentMetadata,
  BadRequestException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { UserService } from 'src/modules/user/service/user.service';

@Injectable()
export class UserIdValidationPipe implements PipeTransform<string> {
  constructor(private readonly userService: UserService) {}

  async transform(value: string, metadata: ArgumentMetadata) {
    if (!isUUID(value)) {
      throw new BadRequestException('Invalid userId');
    }
    const user = await this.userService.getUserById({ userId: value });

    if (user._id) {
      return value;
    }
  }
}
