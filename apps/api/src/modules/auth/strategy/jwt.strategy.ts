import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import {
  AuthenticatedActor,
  MembershipStatus,
  Permission,
  resolvePermissionsForRoles,
  TenantRole,
} from '@openlms/types';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { RolePermissions } from 'src/modules/common/rbac/rbac';
import { MembershipService } from 'src/modules/membership/membership.service';
import { UserService } from 'src/modules/user/service/user.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly logger = new Logger(JwtStrategy.name);

  constructor(
    private readonly usersService: UserService,
    private readonly membershipService: MembershipService,
    private readonly requestContext: RequestContext,
    configService: ConfigService,
  ) {
    const extractJwtFromCookieOrBearer = (req: any) => {
      const bearerToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
      if (bearerToken) {
        return bearerToken;
      }
      if (req?.cookies?.access_token) {
        return req.cookies.access_token;
      }
      return null;
    };

    super({
      jwtFromRequest: extractJwtFromCookieOrBearer,
      ignoreExpiration: false,
      secretOrKey:
        configService.get<string>('JWT_SECRET_KEY') || 'default_jwt_secret_key',
    });
  }

  async validate(payload: any): Promise<AuthenticatedActor & { id: any; user_id: string }> {
    const user = await this.usersService.getUser({ email: payload.email });
    if (!user || user.status !== 'ACTIVE' || user.is_deleted) {
      throw new UnauthorizedException('User account is inactive or not found');
    }

    const activeTenantId = this.requestContext.get('tenantId');
    const isSuperAdmin = Boolean(user.is_super_admin);

    let roles: TenantRole[] = [];
    let permissions: Permission[] = [];

    if (activeTenantId) {
      if (payload.tid && payload.tid !== activeTenantId && !isSuperAdmin) {
        throw new UnauthorizedException(
          'Authentication token is not scoped to this tenant',
        );
      }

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
            'User is not an active member of this workspace',
          );
        }

        roles = membership.roles;
        permissions = resolvePermissionsForRoles(roles);
      }
    } else if (isSuperAdmin) {
      roles = [TenantRole.TENANT_OWNER];
      permissions = Object.values(Permission);
    } else {
      // Root-platform requests fall back cleanly for global user routes
      permissions = (user.roles || []).flatMap(
        (r) => RolePermissions[r] || [],
      );
    }

    return {
      id: user._id,
      user_id: user.user_id,
      userId: String(user._id),
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      profilePictureUrl: user.profile_picture_url || undefined,
      mobileNumber: user.mobile_number || undefined,
      isSuperAdmin,
      tenantId: activeTenantId,
      roles,
      permissions,
    };
  }
}
