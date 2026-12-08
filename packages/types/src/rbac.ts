import { z } from 'zod';

export enum PlatformRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
}

export enum TenantRole {
  TENANT_OWNER = 'TENANT_OWNER',
  TENANT_ADMIN = 'TENANT_ADMIN',
  INSTRUCTOR = 'INSTRUCTOR',
  REVIEWER = 'REVIEWER',
  LEARNER = 'LEARNER',
}

export enum Permission {
  TENANT_MANAGE = 'tenant.manage',
  TENANT_BILLING = 'tenant.billing',
  THEME_READ = 'theme.read',
  THEME_WRITE = 'theme.write',
  THEME_PUBLISH = 'theme.publish',
  COURSE_READ = 'course.read',
  COURSE_CREATE = 'course.create',
  COURSE_UPDATE = 'course.update',
  COURSE_DELETE = 'course.delete',
  COURSE_REVIEW = 'course.review',
  COURSE_PUBLISH = 'course.publish',
  ENROLLMENT_READ = 'enrollment.read',
  ENROLLMENT_MANAGE = 'enrollment.manage',
  PAYMENT_CONFIGURE = 'payment.configure',
  PAYMENT_REFUND = 'payment.refund',
  CERTIFICATE_ISSUE = 'certificate.issue',
  AI_CONFIGURE = 'ai.configure',
  AI_USE = 'ai.use',
  INTEGRATION_MANAGE = 'integration.manage',
}

export const TenantRolePermissions: Record<TenantRole, Permission[]> = {
  [TenantRole.TENANT_OWNER]: Object.values(Permission),
  [TenantRole.TENANT_ADMIN]: [
    Permission.THEME_READ,
    Permission.THEME_WRITE,
    Permission.THEME_PUBLISH,
    Permission.COURSE_READ,
    Permission.COURSE_CREATE,
    Permission.COURSE_UPDATE,
    Permission.COURSE_DELETE,
    Permission.COURSE_REVIEW,
    Permission.COURSE_PUBLISH,
    Permission.ENROLLMENT_READ,
    Permission.ENROLLMENT_MANAGE,
    Permission.PAYMENT_CONFIGURE,
    Permission.PAYMENT_REFUND,
    Permission.CERTIFICATE_ISSUE,
    Permission.AI_CONFIGURE,
    Permission.AI_USE,
    Permission.INTEGRATION_MANAGE,
  ],
  [TenantRole.INSTRUCTOR]: [
    Permission.THEME_READ,
    Permission.COURSE_READ,
    Permission.COURSE_CREATE,
    Permission.COURSE_UPDATE,
    Permission.COURSE_DELETE,
    Permission.ENROLLMENT_READ,
    Permission.CERTIFICATE_ISSUE,
    Permission.AI_USE,
  ],
  [TenantRole.REVIEWER]: [
    Permission.COURSE_READ,
    Permission.COURSE_REVIEW,
    Permission.COURSE_PUBLISH,
    Permission.ENROLLMENT_READ,
  ],
  [TenantRole.LEARNER]: [
    Permission.COURSE_READ,
    Permission.ENROLLMENT_READ,
    Permission.AI_USE,
  ],
};

export const TenantRoleSchema = z.enum(TenantRole);
export const PlatformRoleSchema = z.enum(PlatformRole);
export const PermissionSchema = z.enum(Permission);

export function resolvePermissionsForRoles(roles: TenantRole[]): Permission[] {
  const permissionSet = new Set<Permission>();
  for (const role of roles) {
    for (const perm of TenantRolePermissions[role] ?? []) {
      permissionSet.add(perm);
    }
  }
  return Array.from(permissionSet);
}

/**
 * Legacy compatibility exports retained while migrating apps/api modules
 * from global roles to TenantMembership RBAC.
 */
export enum Role {
  USER = 'USER',
  CREATOR = 'CREATOR',
  REVIEWER = 'REVIEWER',
}

export const RolePermissions: Record<Role, Permission[]> = {
  [Role.USER]: [Permission.COURSE_READ],
  [Role.CREATOR]: [
    Permission.COURSE_READ,
    Permission.COURSE_CREATE,
    Permission.COURSE_DELETE,
  ],
  [Role.REVIEWER]: [Permission.COURSE_READ, Permission.COURSE_REVIEW],
};
