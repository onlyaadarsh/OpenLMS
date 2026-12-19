import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import {
  MembershipStatus,
  TenantRole,
  TenantStatus,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { AuthService } from './auth.service';
import { TenantGoogleOAuthService } from './tenant-google-oauth.service';

describe('TenantGoogleOAuthService (White-Label Student OAuth)', () => {
  const tenantId = new Types.ObjectId().toHexString();
  let cacheService: CacheService;

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('encrypts secrets, masks previews, enforces plan gating, and runs student-only OAuth callback', async () => {
    let savedDoc: Record<string, any> | null = null;
    const authConfigModelMock: any = {
      findOne: jest.fn(() => ({
        lean: jest.fn(async () => savedDoc),
      })),
      findOneAndUpdate: jest.fn(async (_filter: any, update: any) => {
        savedDoc = { ...(savedDoc || {}), ...update.$set };
        return savedDoc;
      }),
      deleteOne: jest.fn(async () => {
        savedDoc = null;
        return { deletedCount: 1 };
      }),
    };

    let currentPlanAllowed = false;
    let allowSelfSignup = true;
    const tenantServiceMock: any = {
      isSaasPlansEnabled: jest.fn(() => true),
      getTenantDetails: jest.fn(async () => ({
        tenant: { _id: new Types.ObjectId(tenantId), slug: 'thecoder' },
        plan: currentPlanAllowed ? 'starter' : 'demo',
        entitlements: { customAuthProviders: currentPlanAllowed },
      })),
      resolveById: jest.fn(async () => ({
        tenantId,
        slug: 'thecoder',
        name: 'TheCoder',
        host: 'learn.thecoder.in',
        status: TenantStatus.ACTIVE,
        settings: { allowSelfSignup },
      })),
      resolveBySlug: jest.fn(async () => ({
        tenantId,
        slug: 'thecoder',
        name: 'TheCoder',
        host: 'learn.thecoder.in',
        status: TenantStatus.ACTIVE,
        settings: { allowSelfSignup },
      })),
      resolveByHost: jest.fn(async () => ({
        tenantId,
        slug: 'thecoder',
        name: 'TheCoder',
        host: 'learn.thecoder.in',
        status: TenantStatus.ACTIVE,
        settings: { allowSelfSignup },
      })),
    };

    const tenantRepoMock: any = {
      findDomainsByTenantLean: jest.fn(async () => [
        {
          host: 'learn.thecoder.in',
          type: 'custom',
          is_primary: true,
          dns_verified: true,
        },
      ]),
    };

    let foundUser: Record<string, any> | null = null;
    let foundMembership: Record<string, any> | null = null;
    const userRepoMock: any = {
      findByEmailLean: jest.fn(async () => foundUser),
      createUser: jest.fn(async (data: any) => ({
        _id: new Types.ObjectId(),
        ...data,
      })),
    };
    const userServiceMock: any = {
      storeToken: jest.fn(async () => undefined),
    };
    const membershipServiceMock: any = {
      getMembership: jest.fn(async () => foundMembership),
      ensureMembership: jest.fn(async ({ roles }: any) => ({
        roles,
        status: MembershipStatus.ACTIVE,
      })),
    };

    const configService = new ConfigService({
      NODE_ENV: 'production',
      CLIENT_HOMEPAGE: 'https://app.classroot.in',
      JWT_SECRET_KEY: 'test-jwt-secret-key',
      CREDENTIALS_ENCRYPTION_KEY: 'test-cred-enc-key',
    });
    const authService = new AuthService(
      new JwtService({ secret: 'test-jwt-secret-key' }),
      userRepoMock,
      userServiceMock,
      membershipServiceMock,
      tenantServiceMock,
      { get: jest.fn() } as unknown as RequestContext,
      configService,
    );

    const service = new TenantGoogleOAuthService(
      authConfigModelMock,
      tenantServiceMock,
      userRepoMock,
      userServiceMock,
      membershipServiceMock,
      authService,
      { get: jest.fn() } as unknown as RequestContext,
      configService,
      new CredentialEncryptionService(configService),
      cacheService,
      tenantRepoMock,
    );

    // 1. Blocked on plan without customAuthProviders when SAAS_PLANS_ENABLED=true
    await expect(
      service.upsertTenantGoogleConfig(tenantId, {
        enabled: true,
        clientId: '123456.apps.googleusercontent.com',
        clientSecret: 'GOCSPX-secret-9999',
        allowSignUp: true,
      }),
    ).rejects.toThrow(ForbiddenException);

    // 2. Allowed when plan permits customAuthProviders; secret masked and preserved on update
    currentPlanAllowed = true;
    const saved = await service.upsertTenantGoogleConfig(tenantId, {
      enabled: true,
      clientId: '123456.apps.googleusercontent.com',
      clientSecret: 'GOCSPX-secret-9999',
      allowSignUp: true,
    });
    expect(saved.google.enabled).toBe(true);
    expect(saved.google.clientSecretPreview).toBe('••••9999');
    expect(JSON.stringify(saved)).not.toContain('GOCSPX-secret-9999');
    expect(saved.google.callbackUrls).toContain(
      'https://learn.thecoder.in/api/v1/auth/tenant/google/redirect',
    );

    const preserved = await service.upsertTenantGoogleConfig(tenantId, {
      enabled: true,
      clientId: '123456.apps.googleusercontent.com',
      allowSignUp: true,
    });
    expect(preserved.google.clientSecretPreview).toBe('••••9999');

    // 3. Start OAuth strips unsafe /studio next path and binds custom domain callback
    const startUrl = await service.buildStartRedirectUrl({
      req: {
        headers: {
          'x-forwarded-host': 'learn.thecoder.in',
          'x-forwarded-proto': 'https',
        },
      } as any,
      tenantParam: 'thecoder',
      nextParam: '/studio/courses',
    });
    const parsedStart = new URL(startUrl);
    expect(parsedStart.searchParams.get('redirect_uri')).toBe(
      'https://learn.thecoder.in/api/v1/auth/tenant/google/redirect',
    );
    const state = parsedStart.searchParams.get('state')!;

    // 4. Exchange callback for a new student creates LEARNER user & sets redirect
    const origFetch = global.fetch;
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'google-access-tok' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sub: 'g-101',
          email: 'ada@student.com',
          email_verified: true,
          given_name: 'Ada',
          family_name: 'Lovelace',
        }),
      }) as any;

    try {
      const okRes = await service.handleCallback({ code: 'auth-code-1', state });
      expect(okRes.accessToken).toBeTruthy();
      expect(okRes.redirectUrl).toBe('https://learn.thecoder.in/');
      expect(membershipServiceMock.ensureMembership).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId,
          roles: [TenantRole.LEARNER],
        }),
      );

      // State replay must be rejected
      const replayRes = await service.handleCallback({
        code: 'auth-code-1',
        state,
      });
      expect(replayRes.accessToken).toBeUndefined();
      expect(replayRes.redirectUrl).toContain('reason=oauth_failed');

      // 5. Existing Admin/Instructor cannot sign in via Google OAuth
      const adminStartUrl = await service.buildStartRedirectUrl({
        req: {
          headers: {
            'x-forwarded-host': 'learn.thecoder.in',
            'x-forwarded-proto': 'https',
          },
        } as any,
      });
      const adminState = new URL(adminStartUrl).searchParams.get('state')!;

      foundUser = {
        _id: new Types.ObjectId(),
        user_id: 'usr-admin',
        email: 'owner@thecoder.in',
        status: 'ACTIVE',
        is_deleted: false,
        is_super_admin: false,
      };
      foundMembership = {
        status: MembershipStatus.ACTIVE,
        roles: [TenantRole.TENANT_OWNER],
      };

      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ access_token: 'google-access-admin' }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            sub: 'g-admin',
            email: 'owner@thecoder.in',
            email_verified: true,
          }),
        });

      const adminRes = await service.handleCallback({
        code: 'auth-code-2',
        state: adminState,
      });
      expect(adminRes.accessToken).toBeUndefined();
      expect(adminRes.redirectUrl).toContain('reason=admin_password_required');
    } finally {
      global.fetch = origFetch;
    }
  });
});
