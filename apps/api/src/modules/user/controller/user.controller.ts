import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserService } from '../service/user.service';
import { CreateUserDto } from '../dto/createUser.dto';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

@ApiTags('User')
@Controller('user')
export class UserController {
  constructor(private userService: UserService) {}

  @UseGuards(JwtAuthGuard)
  @Get('/me')
  me(@Req() req: Request) {
    const email = req.user['email'];
    if (!email) {
      throw new HttpException(
        'User email not found in token',
        HttpStatus.UNAUTHORIZED,
      );
    }
    Logger.log(`Fetching user details for email: ${email}`);
    return this.userService.getUserByEmail({ email });
  }

  @Post('/create')
  async createUser(@Body() userDetails: CreateUserDto) {
    const user = await this.userService.getUserByEmail({
      email: userDetails.email,
    });
    if (user) {
      throw new HttpException('User already exist', HttpStatus.CONFLICT);
    }
    const details = await this.userService.createUser({ userDetails });
    return details;
  }
}
