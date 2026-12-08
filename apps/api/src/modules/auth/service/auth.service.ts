import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcrypt';
import {
  AuthenticatedActor,
  MembershipStatus,
  Permission,
  resolvePermissionsForRoles,
  TenantRole,
} from '@openlms/types';
import { logger } from 'src/logger/logger.winston';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { MembershipService } from 'src/modules/membership/membership.service';
import { NotificationService } from 'src/modules/notification/notification.service';
import { TenantService } from 'src/modules/tenant/tenant.service';
import { UserRepository } from 'src/modules/user/repository/user.repository';
import { UserService } from 'src/modules/user/service/user.service';

export interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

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
  ) {}

  async register(input: RegisterPayload) {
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

    if (activeTenantId && this.notificationService) {
      const displayName =
        [user.first_name, user.last_name].filter(Boolean).join(' ') ||
        user.email;
      this.notificationService
        .sendWelcomeEmail(activeTenantId, user.email, displayName)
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
      logger.error('Login Error:', error);
      throw error;
    }
  }

  async getCurrentProfile(actor: AuthenticatedActor) {
    const memberships = await this.membershipService.listUserMemberships(
      actor.userId,
    );
    return {
      actor,
      memberships: memberships.map((m) => ({
        id: String(m._id),
        tenantId: String(m.tenant_id),
        roles: m.roles,
        status: m.status,
        joinedAt: m.joined_at,
      })),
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

  async resetPassword(email: string) {
    const user = await this.userRepository.findByEmailWithPassword(email);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const resetToken = this.jwtService.sign(
      { email },
      {
        secret:
          this.configService.get<string>('JWT_SECRET_KEY') ||
          'default_jwt_secret_key',
        expiresIn: '1h',
      },
    );
    await this.userService.storeResetToken(user.user_id, resetToken);

    return {
      success: true,
      message: 'Password reset link has been sent to your email address',
    };
  }

  async confirmResetPassword(token: string, newPassword: string) {
    try {
      const decoded = this.jwtService.verify(token, {
        secret:
          this.configService.get<string>('JWT_SECRET_KEY') ||
          'default_jwt_secret_key',
      });
      const email = decoded.email;

      const user = await this.userRepository.findByEmailWithPassword(email);
      if (!user || user.reset_token !== token) {
        throw new UnauthorizedException('Invalid or expired reset token');
      }

      user.password = newPassword;
      user.reset_token = undefined;
      await this.userRepository.saveUser(user);

      return {
        success: true,
        message: 'Password has been reset successfully',
      };
    } catch {
      throw new UnauthorizedException('Invalid or expired reset token');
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
