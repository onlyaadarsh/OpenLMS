import { SetMetadata } from '@nestjs/common';
import { TenantRole } from '@openlms/types';

export const TENANT_ROLES_KEY = 'tenant_roles';
export const RequireTenantRoles = (...roles: TenantRole[]) =>
  SetMetadata(TENANT_ROLES_KEY, roles);

export const SUPER_ADMIN_KEY = 'require_super_admin';
export const RequireSuperAdmin = () => SetMetadata(SUPER_ADMIN_KEY, true);
