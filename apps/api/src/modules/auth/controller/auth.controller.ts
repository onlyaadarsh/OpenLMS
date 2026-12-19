import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Optional,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedActor,
  ForgotPasswordInput,
  ForgotPasswordInputSchema,
  Permission,
  ResetPasswordConfirmInput,
  ResetPasswordConfirmSchema,
  TenantGoogleAuthConfigInput,
  TenantGoogleAuthConfigInputSchema,
  UpdateProfileInput,
  UpdateProfileInputSchema,
} from '@openlms/types';
import { Request, Response } from 'express';
import { z } from 'zod';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { UserService } from 'src/modules/user/service/user.service';
import { AuthProvider } from 'src/types/auth/userEnum.types';
import { GoogleUser } from 'src/types/auth/userType';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { LoginDto } from '../dto/auth.dto';
import { AuthService } from '../service/auth.service';
import { TenantGoogleOAuthService } from '../service/tenant-google-oauth.service';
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
    @Optional()
    private readonly tenantGoogleOAuthService?: TenantGoogleOAuthService,
    @Optional()
    private readonly requestContext?: RequestContext,
  ) {}

  private getAuthCookieOptions(
    maxAge = 24 * 60 * 60 * 1000,
    requestHost?: string,
  ) {
    const domain = (process.env.AUTH_COOKIE_DOMAIN || '').trim().toLowerCase();
    const bareDomain = domain.replace(/^\./, '');
    const normalizedHost = (requestHost || '')
      .split(',')[0]
      .trim()
      .toLowerCase()
      .split(':')[0];
    const shouldIncludeDomain =
      Boolean(domain) &&
      (!normalizedHost ||
        normalizedHost === bareDomain ||
        normalizedHost.endsWith(`.${bareDomain}`));

    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      maxAge,
      ...(shouldIncludeDomain ? { domain } : {}),
    };
  }

  @Post('/register')
  async register(
    @Body(new ZodValidationPipe(RegisterSchema))
    payload: z.infer<typeof RegisterSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(
      payload,
      this.extractTrustedHostHeader(req),
    );
    res.cookie('access_token', result.access_token, this.getAuthCookieOptions());
    return result;
  }

  @Post('/login')
  async login(
    @Body() payload: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(payload.email, payload.password);
    res.cookie('access_token', result.access_token, this.getAuthCookieOptions());
    return result;
  }

  @Get('/me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentActor() actor: AuthenticatedActor) {
    return this.authService.getCurrentProfile(actor);
  }

  @Patch('/profile')
  @UseGuards(JwtAuthGuard)
  updateProfile(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(UpdateProfileInputSchema))
    payload: UpdateProfileInput,
  ) {
    return this.authService.updateProfile(actor, payload);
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

  private extractTrustedHostHeader(req: Request): string | undefined {
    const headerHost =
      (req.headers['x-tenant-host'] as string | undefined) ||
      (req.headers['x-forwarded-host'] as string | undefined) ||
      req.headers.host;
    return headerHost?.split(',')[0]?.trim();
  }

  @Post('/forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordInputSchema))
    payload: ForgotPasswordInput,
    @Req() req: Request,
  ) {
    return this.authService.requestPasswordReset(
      payload.email,
      this.extractTrustedHostHeader(req),
    );
  }

  @Get('/reset-password/verify')
  async verifyResetToken(@Query('token') token = '') {
    return this.authService.verifyPasswordResetToken(token);
  }

  @Post('/reset-password')
  @HttpCode(HttpStatus.OK)
  async completePasswordReset(
    @Body(new ZodValidationPipe(ResetPasswordConfirmSchema))
    payload: ResetPasswordConfirmInput,
  ) {
    return this.authService.confirmResetPassword(
      payload.token,
      payload.newPassword,
    );
  }

  @Patch('/reset-password')
  async resetPassword(
    @Body(new ZodValidationPipe(ForgotPasswordInputSchema))
    body: ForgotPasswordInput,
    @Req() req: Request,
  ) {
    return this.authService.requestPasswordReset(
      body.email,
      this.extractTrustedHostHeader(req),
    );
  }

  @Patch('/reset-password/confirm')
  async confirmResetPassword(
    @Body(new ZodValidationPipe(ResetPasswordConfirmSchema))
    body: ResetPasswordConfirmInput,
  ) {
    return this.authService.confirmResetPassword(body.token, body.newPassword);
  }

  @Get('/google')
  @UseGuards(GoogleOauthGuard)
  async auth() {
    // Redirects via GoogleStrategy
  }

  @Get('tenant/providers')
  getPublicTenantProviders(@Query('tenant') tenant?: string) {
    if (!this.tenantGoogleOAuthService) {
      return { google: { enabled: false, allowSignUp: false } };
    }
    return this.tenantGoogleOAuthService.getPublicProviders(tenant);
  }

  @Get('tenant/google')
  async startTenantGoogleAuth(
    @Req() req: Request,
    @Res() res: Response,
    @Query('tenant') tenant?: string,
    @Query('next') next?: string,
  ) {
    if (!this.tenantGoogleOAuthService) {
      throw new BadRequestException('Tenant Google OAuth is unavailable');
    }
    const url = await this.tenantGoogleOAuthService.buildStartRedirectUrl({
      req,
      tenantParam: tenant,
      nextParam: next,
    });
    return res.redirect(url);
  }

  @Get('tenant/google/redirect')
  async tenantGoogleAuthCallback(
    @Req() req: Request,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') error?: string,
  ) {
    if (!this.tenantGoogleOAuthService) {
      throw new BadRequestException('Tenant Google OAuth is unavailable');
    }
    const result = await this.tenantGoogleOAuthService.handleCallback({
      code,
      state,
      error,
    });
    if (result.accessToken) {
      const redirectHost = (() => {
        try {
          return new URL(result.redirectUrl).hostname;
        } catch {
          return this.extractTrustedHostHeader(req);
        }
      })();
      res.cookie(
        'access_token',
        result.accessToken,
        this.getAuthCookieOptions(undefined, redirectHost),
      );
    }
    return res.redirect(result.redirectUrl);
  }

  @Get('tenant-config')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  getTenantAuthConfig() {
    const tenantId = this.requestContext?.get('tenantId');
    if (!tenantId || !this.tenantGoogleOAuthService) {
      throw new BadRequestException('Tenant context required');
    }
    return this.tenantGoogleOAuthService.getTenantAuthConfig(tenantId);
  }

  @Put('tenant-config/google')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  upsertTenantGoogleConfig(
    @Body(new ZodValidationPipe(TenantGoogleAuthConfigInputSchema))
    body: TenantGoogleAuthConfigInput,
  ) {
    const tenantId = this.requestContext?.get('tenantId');
    if (!tenantId || !this.tenantGoogleOAuthService) {
      throw new BadRequestException('Tenant context required');
    }
    return this.tenantGoogleOAuthService.upsertTenantGoogleConfig(
      tenantId,
      body,
    );
  }

  @Delete('tenant-config/google')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  deleteTenantGoogleConfig() {
    const tenantId = this.requestContext?.get('tenantId');
    if (!tenantId || !this.tenantGoogleOAuthService) {
      throw new BadRequestException('Tenant context required');
    }
    return this.tenantGoogleOAuthService.deleteTenantGoogleConfig(tenantId);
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

        res.cookie('access_token', token, this.getAuthCookieOptions());

        return res.redirect(redirectURI ?? '/api/v1');
      }
    } catch (error) {
      this.logger.error('Err', error);
      throw error;
    }
  }

  @Get('logout')
  logout(@Res() res: Response) {
    const domain = (process.env.AUTH_COOKIE_DOMAIN || '').trim();
    res.clearCookie('access_token', domain ? { domain } : undefined);
    return res.json({
      success: true,
      error: false,
      message: 'Logout Success',
    });
  }

  @Post('logout')
  logoutPost(@Res() res: Response) {
    return this.logout(res);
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
