import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Logger,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { AuthService } from '../service/auth.service';
import { GoogleOauthGuard, LocalAdminAuthGuard } from '../strategy/authGard';
import { Request, Response } from 'express';
import { UserService } from 'src/modules/user/service/user.service';
import { AuthProvider } from 'src/types/auth/userEnum.types';
import { GoogleUser } from 'src/types/auth/userType';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { LoginDto } from '../dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
    private readonly logger: Logger,
  ) {}

  @Post('/login')
  login(@Body() payload: LoginDto) {
    return this.authService.login(payload.email, payload.password);
  }

  @Put('/refresh-token')
  refreshToken(
    @Req() req: Request,
    @Headers('authorization') authorization: string,
  ) {
    if (!authorization) {
      throw new BadRequestException('Token not found');
    }
    if (!req.user || !req.user['email']) {
      throw new BadRequestException('User information not found in request');
    }
    return this.authService.refreshToken(req.user['email']);
  }

  @Patch('/reset-password')
  async resetPassword(@Body() body: { email: string }) {
    const { email } = body;
    if (!email) {
      throw new BadRequestException('Email is required');
    }
    return this.authService.resetPassword(email);
  }

  @Patch('/reset-password/confirm')
  async confirmResetPassword(
    @Body() body: { token: string; newPassword: string },
  ) {
    const { token, newPassword } = body;
    return this.authService.confirmResetPassword(token, newPassword);
  }

  @Get('/google')
  @UseGuards(GoogleOauthGuard)
  async auth() {
    //
  }

  @Get('google/redirect')
  @UseGuards(GoogleOauthGuard)
  async googleAuthCallback(@Req() req: Request, @Res() res: Response) {
    try {
      const redirectURI = this.configService.get('CLIENT_PAGE');
      if (req.user) {
        const { email, firstName, lastName, profilePicture, emailVerified } =
          req.user as GoogleUser;

        const user = await this.userService.getUserByEmail({ email });
        if (!user) {
          const userDetails = {
            provider: AuthProvider.GOOGLE,
            user_id: `google-${Date.now()}`,
            status: 'ACTIVE',
            is_active: true,
            first_name: firstName,
            last_name: lastName,
            is_email_verified: emailVerified,
            email: email,
            password: null,
            profile_picture_url: profilePicture,
          };
          await this.userService.createUser({ userDetails });
        }

        const token = await this.authService.signedPayload(req.user);

        res.cookie('access_token', token, {
          maxAge: 24 * 60 * 60 * 1000, // 24 hours
          sameSite: true,
          secure: false,
        });

        return res.redirect(redirectURI ?? '/api/v1');
      }
    } catch (error) {
      this.logger.error('Err', error);
      throw error;
    }
  }

  @Get('logout')
  logout(@Req() req: Request, @Res() res: Response) {
    res.clearCookie('access_token');
    return res.json({
      success: true,
      error: false,
      message: 'Logout Success',
    });
  }

  @UseGuards(LocalAdminAuthGuard)
  @Post('admin/login')
  async adminLogin(
    @Res() res: Response,
    @Body() auth: { username: string; password: string },
  ) {
    const token = await this.authService.signedPayload(auth);

    res.cookie('access_token', token, {
      maxAge: 2592000000,
      sameSite: true,
      secure: false,
    });

    res.status(200).json({
      email: auth.username,
      token,
    });
  }
}
