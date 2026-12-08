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
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor } from '@openlms/types';
import { Request, Response } from 'express';
import { z } from 'zod';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { UserService } from 'src/modules/user/service/user.service';
import { AuthProvider } from 'src/types/auth/userEnum.types';
import { GoogleUser } from 'src/types/auth/userType';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { LoginDto } from '../dto/auth.dto';
import { AuthService } from '../service/auth.service';
import {
  GoogleOauthGuard,
  JwtAuthGuard,
  LocalAdminAuthGuard,
} from '../strategy/authGard';

const RegisterSchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(1).max(60),
  email: z.string().trim().email(),
  password: z.string().min(7).max(64),
});

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
    private readonly logger: Logger,
  ) {}

  @Post('/register')
  async register(
    @Body(new ZodValidationPipe(RegisterSchema))
    payload: z.infer<typeof RegisterSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(payload);
    res.cookie('access_token', result.access_token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 24 * 60 * 60 * 1000,
    });
    return result;
  }

  @Post('/login')
  async login(
    @Body() payload: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(payload.email, payload.password);
    res.cookie('access_token', result.access_token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 24 * 60 * 60 * 1000,
    });
    return result;
  }

  @Get('/me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentActor() actor: AuthenticatedActor) {
    return this.authService.getCurrentProfile(actor);
  }

  @Put('/refresh-token')
  @UseGuards(JwtAuthGuard)
  refreshToken(
    @Req() req: Request,
    @Headers('authorization') authorization: string,
  ) {
    if (!authorization && !req.cookies?.access_token) {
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
    // Redirects via GoogleStrategy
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
            email,
            password: null,
            profile_picture_url: profilePicture,
          };
          await this.userService.createUser({ userDetails });
        }

        const token = await this.authService.signedPayload(req.user);

        res.cookie('access_token', token, {
          httpOnly: true,
          maxAge: 24 * 60 * 60 * 1000,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
        });

        return res.redirect(redirectURI ?? '/api/v1');
      }
    } catch (error) {
      this.logger.error('Err', error);
      throw error;
    }
  }

  @Get('logout')
  logout(@Res() res: Response) {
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
      httpOnly: true,
      maxAge: 2592000000,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });

    res.status(200).json({
      email: auth.username,
      token,
    });
  }
}
