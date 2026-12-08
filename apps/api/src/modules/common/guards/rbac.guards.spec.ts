import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission, TenantRole } from '@openlms/types';
import { PermissionGuard } from './permission.guard';
import { RolesGuard } from './roles.guard';

describe('Multi-tenant RBAC Guards', () => {
  const createContext = (user: any) =>
    ({
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as any;

  it('PermissionGuard enforces permissions and grants super admins', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue([Permission.THEME_PUBLISH]),
    } as unknown as Reflector;
    const guard = new PermissionGuard(reflector);

    expect(() =>
      guard.canActivate(
        createContext({
          isSuperAdmin: false,
          permissions: [Permission.COURSE_READ],
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(
      guard.canActivate(
        createContext({
          isSuperAdmin: false,
          permissions: [Permission.THEME_PUBLISH],
        }),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        createContext({
          isSuperAdmin: true,
          permissions: [],
        }),
      ),
    ).toBe(true);
  });

  it('RolesGuard enforces tenant roles cleanly', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(false) // SUPER_ADMIN_KEY
        .mockReturnValueOnce([TenantRole.TENANT_OWNER, TenantRole.INSTRUCTOR]) // TENANT_ROLES_KEY
        .mockReturnValueOnce(undefined), // ROLES_KEY
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          isSuperAdmin: false,
          roles: [TenantRole.INSTRUCTOR],
        }),
      ),
    ).toBe(true);
  });
});
