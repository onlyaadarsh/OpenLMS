import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hash } from 'bcrypt';
import { Types } from 'mongoose';
import { MembershipStatus, TenantRole } from '@openlms/types';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const userObjectId = new Types.ObjectId();

  it('registers a user in tenant context and assigns LEARNER membership', async () => {
    const userRepoMock: any = {
      findByEmailLean: jest.fn().mockResolvedValue(null),
      createUser: jest.fn().mockResolvedValue({
        _id: userObjectId,
        user_id: 'usr-1',
        email: 'student@acme.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        is_super_admin: false,
      }),
    };
    const userServiceMock: any = {
      storeToken: jest.fn().mockResolvedValue(undefined),
    };
    const membershipServiceMock: any = {
      ensureMembership: jest.fn().mockResolvedValue({
        roles: [TenantRole.LEARNER],
      }),
    };
    const tenantServiceMock: any = {
      resolveById: jest.fn().mockResolvedValue({
        tenantId,
        settings: { allowSelfSignup: true },
      }),
    };

    const service = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      userServiceMock,
      membershipServiceMock,
      tenantServiceMock,
      { get: jest.fn().mockReturnValue(tenantId) } as unknown as RequestContext,
      new ConfigService({ JWT_SECRET_KEY: 'test-secret', JWT_EXPIRATION_TIME: '1h' }),
    );

    const res = await service.register({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'student@acme.com',
      password: 'Password123!',
    });

    expect(res.roles).toEqual([TenantRole.LEARNER]);
    expect(res.access_token).toBeTruthy();
    expect(membershipServiceMock.ensureMembership).toHaveBeenCalledWith({
      tenantId,
      userId: String(userObjectId),
      roles: [TenantRole.LEARNER],
    });
  });

  it('rejects duplicate registrations and non-members logging into a workspace', async () => {
    const hashedPassword = await hash('Password123!', 4);
    const userRepoMock: any = {
      findByEmailLean: jest.fn().mockResolvedValue({ _id: userObjectId }),
      findByEmailWithPassword: jest.fn().mockResolvedValue({
        _id: userObjectId,
        user_id: 'usr-1',
        email: 'user@other.com',
        password: hashedPassword,
        status: 'ACTIVE',
        is_deleted: false,
        is_super_admin: false,
        roles: [],
      }),
    };
    const membershipServiceMock: any = {
      getMembership: jest.fn().mockResolvedValue({
        status: MembershipStatus.SUSPENDED,
      }),
    };

    const service = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      { storeToken: jest.fn() } as any,
      membershipServiceMock,
      {} as any,
      { get: jest.fn().mockReturnValue(tenantId) } as unknown as RequestContext,
      new ConfigService({ JWT_SECRET_KEY: 'test-secret' }),
    );

    await expect(
      service.register({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'user@other.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.login('user@other.com', 'Password123!'),
    ).rejects.toThrow(ForbiddenException);
  });
});
