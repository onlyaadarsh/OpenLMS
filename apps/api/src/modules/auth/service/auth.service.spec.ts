import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'crypto';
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

  it('prevents account enumeration, hashes reset tokens, blocks host poisoning, and rate-limits forgot-password requests', async () => {
    const cacheStore = new Map<string, number>();
    const cacheMock: any = {
      get: jest.fn(async (key: string) => cacheStore.get(key) ?? null),
      set: jest.fn(async (key: string, val: number) => {
        cacheStore.set(key, val);
      }),
    };

    const userRepoMock: any = {
      findByEmailWithPassword: jest.fn().mockResolvedValueOnce(null).mockResolvedValue({
        _id: userObjectId,
        user_id: 'usr-1',
        email: 'ada@acme.com',
        first_name: 'Ada',
        last_name: 'Lovelace',
        status: 'ACTIVE',
        is_deleted: false,
        is_super_admin: false,
      }),
      setResetTokenHash: jest.fn().mockResolvedValue(undefined),
    };

    const membershipMock: any = {
      getMembership: jest.fn().mockResolvedValue({
        status: MembershipStatus.ACTIVE,
      }),
    };

    const notificationMock: any = {
      sendPasswordResetEmail: jest.fn().mockResolvedValue({ status: 'simulated' }),
    };

    const requestContextMock = {
      get: jest.fn((key: string) => {
        if (key === 'tenantId') return tenantId;
        if (key === 'tenantSlug') return 'acme';
        if (key === 'host') return 'acme.openlms.local';
        return undefined;
      }),
    } as unknown as RequestContext;

    const service = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      {} as any,
      membershipMock,
      {} as any,
      requestContextMock,
      new ConfigService({
        JWT_SECRET_KEY: 'test-secret',
        CLIENT_HOMEPAGE: 'http://localhost:3000',
      }),
      notificationMock,
      cacheMock,
    );

    const unknownRes = await service.requestPasswordReset('nobody@acme.com');
    expect(unknownRes.success).toBe(true);
    expect(userRepoMock.setResetTokenHash).not.toHaveBeenCalled();
    expect(notificationMock.sendPasswordResetEmail).not.toHaveBeenCalled();

    const activeRes = await service.requestPasswordReset(
      'ADA@acme.com',
      'evil.attacker.com',
    );
    expect(activeRes.success).toBe(true);
    expect(activeRes.message).toBe(unknownRes.message);
    expect(userRepoMock.setResetTokenHash).toHaveBeenCalledTimes(1);

    const [storedUserId, storedHash, expiresAt] =
      userRepoMock.setResetTokenHash.mock.calls[0];
    expect(storedUserId).toEqual(userObjectId);
    expect(expiresAt).toBeInstanceOf(Date);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());

    const [, recipientEmail, , resetUrl] =
      notificationMock.sendPasswordResetEmail.mock.calls[0];
    expect(recipientEmail).toBe('ada@acme.com');
    expect(resetUrl).toMatch(
      /^http:\/\/localhost:3000\/acme\/reset-password\?token=/,
    );
    expect(resetUrl).not.toContain('evil.attacker.com');

    const rawToken = decodeURIComponent(resetUrl.split('?token=')[1]);
    expect(rawToken.length).toBeGreaterThanOrEqual(64);
    expect(storedHash).not.toBe(rawToken);
    expect(storedHash).toBe(
      createHash('sha256').update(rawToken).digest('hex'),
    );

    for (let i = 0; i < 4; i++) {
      await service.requestPasswordReset('ada@acme.com');
    }

    await expect(service.requestPasswordReset('ada@acme.com')).rejects.toThrow(
      HttpException,
    );
  });

  it('verifies opaque hashed tokens, enforces password strength, and clears sessions on reset', async () => {
    const rawToken = 'a'.repeat(64);
    const expectedHash = createHash('sha256').update(rawToken).digest('hex');
    const mockUserDoc: any = {
      _id: userObjectId,
      email: 'ada@acme.com',
    };

    const userRepoMock: any = {
      findByResetTokenHash: jest.fn(async (hashVal: string) =>
        hashVal === expectedHash ? mockUserDoc : null,
      ),
      updatePasswordAndClearReset: jest
        .fn()
        .mockResolvedValue({ ...mockUserDoc }),
    };

    const service = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      {} as any,
      {} as any,
      {} as any,
      { get: jest.fn() } as unknown as RequestContext,
      new ConfigService({ JWT_SECRET_KEY: 'test-secret' }),
    );

    expect(await service.verifyPasswordResetToken('short')).toEqual({
      valid: false,
    });
    expect(await service.verifyPasswordResetToken('b'.repeat(64))).toEqual({
      valid: false,
    });
    expect(await service.verifyPasswordResetToken(rawToken)).toEqual({
      valid: true,
    });

    await expect(
      service.confirmResetPassword(rawToken, 'short'),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.confirmResetPassword('b'.repeat(64), 'StrongPass123!'),
    ).rejects.toThrow(UnauthorizedException);

    const confirmRes = await service.confirmResetPassword(
      rawToken,
      'StrongPass123!',
    );
    expect(confirmRes.success).toBe(true);
    expect(userRepoMock.updatePasswordAndClearReset).toHaveBeenCalledWith(
      mockUserDoc,
      'StrongPass123!',
    );
  });

  it('updates authenticated user profile details and rejects unsafe avatar URLs', async () => {
    const userRepoMock: any = {
      updateUserProfile: jest.fn().mockResolvedValue({
        _id: userObjectId,
        first_name: 'Grace',
        last_name: 'Hopper',
        mobile_number: '+1-555-0100',
        profile_picture_url: '/api/v1/storage/public?key=tenants/t1/avatars/pic.png',
      }),
    };

    const service = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      {} as any,
      {} as any,
      {} as any,
      { get: jest.fn() } as unknown as RequestContext,
      new ConfigService({ JWT_SECRET_KEY: 'test-secret' }),
    );

    const actor: any = {
      userId: String(userObjectId),
      email: 'ada@acme.com',
      isSuperAdmin: false,
      roles: [TenantRole.LEARNER],
      permissions: [],
    };

    await expect(
      service.updateProfile(actor, {
        firstName: 'Grace',
        lastName: 'Hopper',
        profilePictureUrl: 'javascript:alert(1)',
      }),
    ).rejects.toThrow(BadRequestException);

    const updated = await service.updateProfile(actor, {
      firstName: 'Grace',
      lastName: 'Hopper',
      mobileNumber: '+1-555-0100',
      profilePictureUrl: '/api/v1/storage/public?key=tenants/t1/avatars/pic.png',
    });

    expect(updated.success).toBe(true);
    expect(updated.actor.firstName).toBe('Grace');
    expect(updated.actor.profilePictureUrl).toBe(
      '/api/v1/storage/public?key=tenants/t1/avatars/pic.png',
    );
  });

  it('includes saasPlansEnabled flag in getCurrentProfile for open-source vs SaaS decoupling', async () => {
    const actor: any = {
      userId: String(userObjectId),
      email: 'ada@acme.com',
      isSuperAdmin: false,
      roles: [],
      permissions: [],
    };
    const membershipMock: any = {
      listUserMemberships: jest.fn().mockResolvedValue([]),
    };
    const userRepoMock: any = {
      findByIdLean: jest.fn().mockResolvedValue({
        _id: userObjectId,
        entitled_plan: 'demo',
      }),
    };

    const ossAuth = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      {} as any,
      membershipMock,
      { isSaasPlansEnabled: () => false } as any,
      { get: jest.fn() } as unknown as RequestContext,
      new ConfigService({ JWT_SECRET_KEY: 'test-secret' }),
    );
    const ossProfile = await ossAuth.getCurrentProfile(actor);
    expect(ossProfile.saasPlansEnabled).toBe(false);

    const saasAuth = new AuthService(
      new JwtService({ secret: 'test-secret' }),
      userRepoMock,
      {} as any,
      membershipMock,
      { isSaasPlansEnabled: () => true } as any,
      { get: jest.fn() } as unknown as RequestContext,
      new ConfigService({ JWT_SECRET_KEY: 'test-secret' }),
    );
    const saasProfile = await saasAuth.getCurrentProfile(actor);
    expect(saasProfile.saasPlansEnabled).toBe(true);
  });
});
