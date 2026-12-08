import { describe, expect, it } from 'vitest';
import { TenantRole, type AuthenticatedActor } from '@openlms/types';
import { canAccessStudio, getPostAuthRedirectPath } from '../client/auth-session';

function makeActor(
  roles: TenantRole[],
  isSuperAdmin = false,
): AuthenticatedActor {
  return {
    userId: 'user-1',
    email: 'user@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    tenantId: 'tenant-1',
    isSuperAdmin,
    roles,
    permissions: [],
  };
}

describe('Admin vs Learner session routing helpers', () => {
  it('grants Studio access to studio management roles and super admins', () => {
    expect(canAccessStudio(null)).toBe(false);
    expect(canAccessStudio(makeActor([TenantRole.LEARNER]))).toBe(false);
    expect(canAccessStudio(makeActor([TenantRole.TENANT_OWNER]))).toBe(true);
    expect(canAccessStudio(makeActor([TenantRole.TENANT_ADMIN]))).toBe(true);
    expect(canAccessStudio(makeActor([TenantRole.INSTRUCTOR]))).toBe(true);
    expect(canAccessStudio(makeActor([TenantRole.REVIEWER]))).toBe(true);
    expect(canAccessStudio(makeActor([], true))).toBe(true);
  });

  it('routes admins/instructors to /studio and learners to /my-learning', () => {
    expect(getPostAuthRedirectPath([TenantRole.LEARNER])).toBe('/my-learning');
    expect(getPostAuthRedirectPath([])).toBe('/my-learning');
    expect(getPostAuthRedirectPath(undefined)).toBe('/my-learning');
    expect(getPostAuthRedirectPath([TenantRole.TENANT_OWNER])).toBe('/studio');
    expect(getPostAuthRedirectPath([TenantRole.TENANT_ADMIN])).toBe('/studio');
    expect(getPostAuthRedirectPath([TenantRole.INSTRUCTOR])).toBe('/studio');
    expect(getPostAuthRedirectPath([TenantRole.REVIEWER])).toBe('/studio');
    expect(getPostAuthRedirectPath([], true)).toBe('/studio');
  });
});
