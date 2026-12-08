import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedActor, Permission } from '@openlms/types';
import { PERMISSIONS_KEY } from '../decorators/permission.decorator';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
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

    const granted = Array.isArray(actor.permissions) ? actor.permissions : [];
    const hasAll = requiredPermissions.every((perm) => granted.includes(perm));
    if (!hasAll) {
      throw new ForbiddenException('Not enough permissions');
    }

    return true;
  }
}
