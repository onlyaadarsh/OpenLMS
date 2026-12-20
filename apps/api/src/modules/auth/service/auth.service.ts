import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcrypt';
import {
  AuthenticatedActor,
  getPlanEntitlements,
  MembershipStatus,
  normalizePlanKey,
  Permission,
  resolvePermissionsForRoles,
  TenantPlan,
  TenantRole,
  UpdateProfileInput,
} from '@openlms/types';
import { logger } from 'src/logger/logger.winston';
import { CacheService } from 'src/modules/cache/cache.service';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { MembershipService } from 'src/modules/membership/membership.service';
import { NotificationService } from 'src/modules/notification/notification.service';
import { PlanCatalogService } from 'src/modules/platform-plans/plan-catalog.service';
import { TenantService } from 'src/modules/tenant/tenant.service';
import { UserRepository } from 'src/modules/user/repository/user.repository';
import { UserService } from 'src/modules/user/service/user.service';
import { MonthlyActiveStudentService } from 'src/modules/tenant/monthly-active-student.service';

export interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_RATE_LIMIT_WINDOW_SECONDS = 15 * 60;
const RESET_RATE_LIMIT_MAX_ATTEMPTS = 5;
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account matches that email address, a password reset link has been sent.';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly userRepository: UserRepository,
    private readonly userService: UserService,
    private readonly membershipService: MembershipService,
    private readonly tenantService: TenantService,
    private readonly requestContext: RequestContext,
    private readonly configService: ConfigService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly cacheService?: CacheService,
    @Optional() private readonly planCatalogService?: PlanCatalogService,
    @Optional()
    private readonly monthlyActiveStudentService?: MonthlyActiveStudentService,
  ) {}

  async register(input: RegisterPayload, incomingHost?: string) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmailLean(email);
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const activeTenantId = this.requestContext.get('tenantId');
    if (activeTenantId) {
      const tenant = await this.tenantService.resolveById(activeTenantId);
      if (tenant && !tenant.settings.allowSelfSignup) {
        throw new ForbiddenException(
          'Self-registration is disabled for this workspace',
        );
      }
    }

    const user = await this.userRepository.createUser({
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      email,
      password: input.password,
      status: 'ACTIVE',
    });

    let roles: TenantRole[] = [];
    let permissions: Permission[] = [];

    if (activeTenantId) {
      const membership = await this.membershipService.ensureMembership({
        tenantId: activeTenantId,
        userId: String(user._id),
        roles: [TenantRole.LEARNER],
      });
      roles = membership.roles;
      permissions = resolvePermissionsForRoles(roles);
    }

    const token = await this.signedPayload({
      id: user._id,
      email: user.email,
      sub: user.user_id,
      tid: activeTenantId,
      roles,
      isSuperAdmin: Boolean(user.is_super_admin),
    });

    await this.userService.storeToken(user.user_id, token);
    if (activeTenantId && roles.includes(TenantRole.LEARNER)) {
      await this.recordLearnerLogin(activeTenantId, String(user._id), roles);
    }

    if (activeTenantId && this.notificationService) {
      const displayName =
        [user.first_name, user.last_name].filter(Boolean).join(' ') ||
        user.email;
      const { siteOrigin } = this.resolveSafeResetBaseUrl(incomingHost);
      this.notificationService
        .sendWelcomeEmail(activeTenantId, user.email, displayName, siteOrigin)
        .catch(() => undefined);
    }

    return {
      success: true,
      message: 'Registration successful',
      access_token: token,
      user: {
        id: String(user._id),
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
      },
      tenantId: activeTenantId,
      roles,
      permissions,
    };
  }

  async login(email: string, password: string) {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const user = await this.userRepository.findByEmailWithPassword(
        normalizedEmail,
      );
      if (!user || user.status !== 'ACTIVE' || user.is_deleted) {
        throw new NotFoundException('User not found');
      }

      const passwordMatch = user.password
        ? await compare(password, user.password)
        : false;
      if (!passwordMatch) {
        throw new BadRequestException('Invalid email or password');
      }

      const activeTenantId = this.requestContext.get('tenantId');
      const isSuperAdmin = Boolean(user.is_super_admin);
      let roles: TenantRole[] = [];
      let permissions: Permission[] = [];

      if (activeTenantId) {
        if (isSuperAdmin) {
          roles = [TenantRole.TENANT_OWNER];
          permissions = Object.values(Permission);
        } else {
          const membership = await this.membershipService.getMembership(
            activeTenantId,
            String(user._id),
          );
          if (!membership || membership.status !== MembershipStatus.ACTIVE) {
            throw new ForbiddenException(
              'Account is not registered as an active member of this workspace',
            );
          }
          roles = membership.roles;
          permissions = resolvePermissionsForRoles(roles);
        }
      }

      const payload = {
        id: user._id,
        email: user.email,
        sub: user.user_id,
        tid: activeTenantId,
        roles: roles.length ? roles : user.roles,
        isSuperAdmin,
      };
      const token = await this.signedPayload(payload);
      await this.userService.storeToken(user.user_id, token);
      if (activeTenantId && roles.includes(TenantRole.LEARNER)) {
        await this.recordLearnerLogin(
          activeTenantId,
          String(user._id),
          roles,
        );
      }

      return {
        success: true,
        message: 'Login successful',
        access_token: token,
        user: {
          id: String(user._id),
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          isSuperAdmin,
        },
        tenantId: activeTenantId,
        roles,
        permissions,
      };
    } catch (error) {
      if (
        typeof (error as any)?.getStatus === 'function' &&
        (error as any).getStatus() < 500
      ) {
        logger.warn(
          `Login rejected: ${error instanceof Error ? error.message : 'client error'}`,
          { context: 'AuthService' },
        );
      } else {
        logger.error('Login Error', {
          context: 'AuthService',
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
      }
      throw error;
    }
  }

  async getCurrentProfile(actor: AuthenticatedActor) {
    const [memberships, user] = await Promise.all([
      this.membershipService.listUserMemberships(actor.userId),
      typeof this.userRepository.findByIdLean === 'function'
        ? this.userRepository.findByIdLean(actor.userId)
        : Promise.resolve(null),
    ]);
    const expiresAt = user?.entitled_plan_expires_at
      ? new Date(user.entitled_plan_expires_at)
      : null;
    const isExpired = Boolean(expiresAt && expiresAt.getTime() <= Date.now());
    const defaultPlanKey = this.planCatalogService
      ? await this.planCatalogService.getDefaultPlanKey()
      : TenantPlan.DEMO;
    const entitledPlan = isExpired
      ? defaultPlanKey
      : normalizePlanKey(user?.entitled_plan);
    const entitlements = this.planCatalogService
      ? await this.planCatalogService.getPlanEntitlements(entitledPlan)
      : getPlanEntitlements(entitledPlan);
    const saasPlansEnabled =
      typeof this.tenantService?.isSaasPlansEnabled === 'function'
        ? this.tenantService.isSaasPlansEnabled()
        : String(
            this.configService.get<string>('SAAS_PLANS_ENABLED') ??
              process.env.SAAS_PLANS_ENABLED ??
              'false',
          ).toLowerCase() === 'true';
    return {
      actor,
      saasPlansEnabled,
      entitledPlan: entitlements.plan,
      entitlements,
      entitledPlanExpiresAt: isExpired
        ? null
        : user?.entitled_plan_expires_at || null,
      memberships: memberships.map((m) => ({
        id: String(m._id),
        tenantId: String(m.tenant_id),
        roles: m.roles,
        status: m.status,
        joinedAt: m.joined_at,
      })),
    };
  }

  async updateProfile(actor: AuthenticatedActor, input: UpdateProfileInput) {
    const rawAvatar = input.profilePictureUrl?.trim() || undefined;
    if (
      rawAvatar &&
      !/^(https?:\/\/|\/api\/v1\/storage\/public\?)/i.test(rawAvatar)
    ) {
      throw new BadRequestException(
        'Profile picture URL must be an https:// URL or uploaded asset path',
      );
    }

    const updated = await this.userRepository.updateUserProfile(actor.userId, {
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      mobile_number: input.mobileNumber?.trim() || undefined,
      profile_picture_url: rawAvatar,
    });

    if (!updated) {
      throw new NotFoundException('User account not found');
    }

    return {
      success: true,
      actor: {
        ...actor,
        firstName: updated.first_name,
        lastName: updated.last_name,
        mobileNumber: updated.mobile_number || undefined,
        profilePictureUrl: updated.profile_picture_url || undefined,
      },
    };
  }

  async refreshToken(email: string) {
    const user = await this.userRepository.findByEmailWithPassword(email);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const activeTenantId = this.requestContext.get('tenantId');
    const newToken = await this.signedPayload({
      id: user._id,
      email: user.email,
      sub: user.user_id,
      tid: activeTenantId,
      isSuperAdmin: Boolean(user.is_super_admin),
    });
    await this.userService.storeToken(user.user_id, newToken);

    return {
      success: true,
      message: 'Token refreshed successfully',
      access_token: newToken,
    };
  }

  private hashResetToken(rawToken: string): string {
    return createHash('sha256').update(rawToken.trim()).digest('hex');
  }

  private resolveSafeResetBaseUrl(incomingHost?: string): {
    resetBaseUrl: string;
    siteOrigin: string;
  } {
    const configuredClientBase = (
      this.configService.get<string>('CLIENT_HOMEPAGE') ||
      this.configService.get<string>('CLIENT_PAGE') ||
      'http://localhost:3000'
    ).replace(/\/+$/, '');

    let configuredOrigin = configuredClientBase;
    let configuredProtocol = 'https:';
    try {
      const parsed = new URL(configuredClientBase);
      configuredOrigin = parsed.origin;
      configuredProtocol = parsed.protocol;
    } catch {
      configuredOrigin = 'http://localhost:3000';
      configuredProtocol = 'http:';
    }

    const resolvedSlug = this.requestContext.get('tenantSlug');
    const resolvedHost = this.requestContext.get('host');
    const normalizedIncoming = incomingHost?.trim().toLowerCase() ?? '';
    const incomingHostname = normalizedIncoming.split(':')[0];

    if (
      resolvedHost &&
      incomingHostname &&
      incomingHostname === resolvedHost.toLowerCase() &&
      normalizedIncoming !== 'localhost' &&
      !normalizedIncoming.startsWith('localhost:')
    ) {
      const origin = `${configuredProtocol}//${normalizedIncoming}`;
      return { resetBaseUrl: origin, siteOrigin: origin };
    }

    if (resolvedSlug) {
      const sitePathOrigin = `${configuredOrigin}/${encodeURIComponent(resolvedSlug)}`;
      return {
        resetBaseUrl: sitePathOrigin,
        siteOrigin: sitePathOrigin,
      };
    }

    return {
      resetBaseUrl: configuredClientBase,
      siteOrigin: configuredOrigin,
    };
  }

  async requestPasswordReset(email: string, incomingHost?: string) {
    const normalizedEmail = email.trim().toLowerCase();

    if (this.cacheService) {
      const rateKey = `auth:pw-reset:${createHash('sha256').update(normalizedEmail).digest('hex')}`;
      const attempts = (await this.cacheService.get<number>(rateKey)) ?? 0;
      if (attempts >= RESET_RATE_LIMIT_MAX_ATTEMPTS) {
        throw new HttpException(
          'Too many password reset requests. Please try again later.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      await this.cacheService.set(
        rateKey,
        attempts + 1,
        RESET_RATE_LIMIT_WINDOW_SECONDS,
      );
    }

    const user =
      await this.userRepository.findByEmailWithPassword(normalizedEmail);
    if (!user || user.status !== 'ACTIVE' || user.is_deleted) {
      return {
        success: true,
        message: GENERIC_FORGOT_PASSWORD_MESSAGE,
      };
    }

    const activeTenantId = this.requestContext.get('tenantId');
    if (activeTenantId && !user.is_super_admin) {
      const membership = await this.membershipService.getMembership(
        activeTenantId,
        String(user._id),
      );
      if (!membership || membership.status !== MembershipStatus.ACTIVE) {
        return {
          success: true,
          message: GENERIC_FORGOT_PASSWORD_MESSAGE,
        };
      }
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await this.userRepository.setResetTokenHash(user._id, tokenHash, expiresAt);

    const { resetBaseUrl, siteOrigin } =
      this.resolveSafeResetBaseUrl(incomingHost);
    const resetUrl = `${resetBaseUrl.replace(/\/+$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const displayName =
      [user.first_name, user.last_name].filter(Boolean).join(' ') ||
      user.email;

    if (this.notificationService) {
      try {
        await this.notificationService.sendPasswordResetEmail(
          activeTenantId,
          user.email,
          displayName,
          resetUrl,
          siteOrigin,
        );
      } catch (err) {
        logger.warn(
          `Password reset email dispatch error for user ${user._id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    return {
      success: true,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    };
  }

  async resetPassword(email: string) {
    return this.requestPasswordReset(email);
  }

  async verifyPasswordResetToken(token: string) {
    if (!token || token.trim().length < 16) {
      return { valid: false };
    }
    const tokenHash = this.hashResetToken(token);
    const user = await this.userRepository.findByResetTokenHash(tokenHash);
    return { valid: Boolean(user) };
  }

  async confirmResetPassword(token: string, newPassword: string) {
    if (!token || token.trim().length < 16) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException(
        'Password must be at least 8 characters long',
      );
    }

    const tokenHash = this.hashResetToken(token);
    const user = await this.userRepository.findByResetTokenHash(tokenHash);
    if (!user) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }

    await this.userRepository.updatePasswordAndClearReset(user, newPassword);

    return {
      success: true,
      message:
        'Password has been reset successfully. You can now sign in with your new password.',
    };
  }

  async recordLearnerLogin(
    tenantId: string,
    userId: string,
    roles: TenantRole[],
  ): Promise<void> {
    if (!roles.includes(TenantRole.LEARNER)) return;
    try {
      await this.monthlyActiveStudentService?.recordStudentLogin(
        tenantId,
        userId,
      );
    } catch (error) {
      logger.error('Failed to record monthly active-student login', {
        context: 'AuthService',
        tenantId,
        userId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async signedPayload(payload: any) {
    const secret =
      this.configService.get<string>('JWT_SECRET_KEY') ||
      'default_jwt_secret_key';
    return this.jwtService.sign(payload, {
      secret,
      expiresIn: this.configService.get<string>('JWT_EXPIRATION_TIME') || '24h',
    });
  }

  async validateUser(email: string, password: string) {
    const user = await this.userRepository.findByEmailWithPassword(email);

    if (user && user.password) {
      const passwordMatch = await compare(password, user.password);
      if (passwordMatch) {
        return user;
      }
    }
    throw new BadRequestException('Invalid Email or password');
  }
}
