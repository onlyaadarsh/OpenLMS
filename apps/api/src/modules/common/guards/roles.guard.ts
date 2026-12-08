import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedActor } from '@openlms/types';
import { ROLES_KEY } from '../decorators/roles.decorator';
import {
  SUPER_ADMIN_KEY,
  TENANT_ROLES_KEY,
} from '../decorators/tenant-roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requireSuperAdmin = this.reflector.getAllAndOverride<boolean>(
      SUPER_ADMIN_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredTenantRoles = this.reflector.getAllAndOverride<string[]>(
      TENANT_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredLegacyRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requiredRoles = requiredTenantRoles ?? requiredLegacyRoles;
    if (!requireSuperAdmin && (!requiredRoles || requiredRoles.length === 0)) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const actor = request.user as AuthenticatedActor | undefined;
    if (!actor) {
      throw new ForbiddenException('User not authenticated');
    }

    if (actor.isSuperAdmin) {
      return true;
    }

    if (requireSuperAdmin) {
      throw new ForbiddenException('Super admin privileges required');
    }

    const userRoles: string[] = Array.isArray(actor.roles) ? actor.roles : [];
    if (!userRoles.some((r) => requiredRoles!.includes(r))) {
      throw new ForbiddenException(
        `Access denied for roles: ${userRoles.join(', ') || 'none'}`,
      );
    }

    return true;
  }
}
