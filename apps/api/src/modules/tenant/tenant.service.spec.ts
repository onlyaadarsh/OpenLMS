import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  DomainType,
  TenantAccountType,
  TenantRole,
  TenantStatus,
} from '@openlms/types';
import { CacheService } from '../cache/cache.service';
import { TenantService } from './tenant.service';

describe('TenantService', () => {
  let cacheService: CacheService;

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('rejects reserved slugs and duplicate slugs', async () => {
    const tenantRepoMock: any = {
      findBySlugLean: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const ownerId = new Types.ObjectId().toHexString();

    await expect(
      service.createTenant(ownerId, {
        name: 'Admin Site',
        slug: 'admin',
        accountType: TenantAccountType.ORGANIZATION,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createTenant(ownerId, {
        name: 'Acme',
        slug: 'acme',
        accountType: TenantAccountType.ORGANIZATION,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('creates tenant, subdomain, TENANT_OWNER membership, and default theme', async () => {
    const tenantId = new Types.ObjectId();
    const themeId = new Types.ObjectId();
    const ownerId = new Types.ObjectId().toHexString();

    const tenantDoc: any = {
      _id: tenantId,
      name: 'Leadership Lab',
      slug: 'leadership-lab',
      status: TenantStatus.ACTIVE,
    };

    const tenantRepoMock: any = {
      findBySlugLean: jest.fn().mockResolvedValue(null),
      createTenant: jest.fn().mockResolvedValue(tenantDoc),
      createDomain: jest.fn().mockResolvedValue({
        host: 'leadership-lab.openlms.io',
      }),
      saveTenant: jest.fn().mockResolvedValue(tenantDoc),
    };
    const membershipMock: any = {
      ensureMembership: jest.fn().mockResolvedValue({}),
    };
    const themeMock: any = {
      provisionDefaultTheme: jest.fn().mockResolvedValue({ _id: themeId }),
    };

    const service = new TenantService(
      tenantRepoMock,
      membershipMock,
      themeMock,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const result = await service.createTenant(ownerId, {
      name: 'Leadership Lab',
      slug: 'leadership-lab',
      accountType: TenantAccountType.ORGANIZATION,
    });

    expect(result.primaryDomain.host).toBe('leadership-lab.openlms.io');
    expect(membershipMock.ensureMembership).toHaveBeenCalledWith({
      tenantId: String(tenantId),
      userId: ownerId,
      roles: [TenantRole.TENANT_OWNER],
    });
    expect(themeMock.provisionDefaultTheme).toHaveBeenCalledWith(
      String(tenantId),
      'Leadership Lab',
    );
    expect(tenantDoc.active_theme_id).toEqual(themeId);
  });

  it('resolves subdomain hosts and caches result in CacheService', async () => {
    const tenantId = new Types.ObjectId();
    const tenantRepoMock: any = {
      findDomainByHostLean: jest.fn().mockResolvedValue(null),
      findBySlugLean: jest.fn().mockResolvedValue({
        _id: tenantId,
        slug: 'acme',
        name: 'Acme Academy',
        status: TenantStatus.ACTIVE,
        settings: { allowSelfSignup: true },
      }),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const first = await service.resolveByHost('acme.openlms.io:3000');
    const second = await service.resolveByHost('acme.openlms.io');

    expect(first?.tenantId).toBe(String(tenantId));
    expect(second?.slug).toBe('acme');
    expect(tenantRepoMock.findBySlugLean).toHaveBeenCalledTimes(1);
  });

  it('authorizes On-Demand TLS only for verified domains and guards primary/delete rules', async () => {
    const tenantId = new Types.ObjectId();
    const unverifiedDomain: any = {
      _id: new Types.ObjectId(),
      tenant_id: tenantId,
      host: 'pending.acme.com',
      type: DomainType.CUSTOM,
      is_primary: false,
      dns_verified: false,
    };
    const verifiedDomain: any = {
      _id: new Types.ObjectId(),
      tenant_id: tenantId,
      host: 'learn.acme.com',
      type: DomainType.CUSTOM,
      is_primary: false,
      dns_verified: true,
    };

    const tenantRepoMock: any = {
      findDomainByHostLean: jest.fn(async (host: string) => {
        if (host === 'pending.acme.com') return unverifiedDomain;
        if (host === 'learn.acme.com') return verifiedDomain;
        return null;
      }),
      findByIdLean: jest.fn(async () => ({
        _id: tenantId,
        slug: 'acme',
        name: 'Acme',
        status: TenantStatus.ACTIVE,
        settings: {},
      })),
      findBySlugLean: jest.fn(async () => null),
      findDomainByIdAndTenant: jest.fn(async (_tId: string, dId: string) =>
        dId === String(unverifiedDomain._id)
          ? unverifiedDomain
          : verifiedDomain,
      ),
      clearPrimaryFlags: jest.fn(async () => ({})),
      saveDomain: jest.fn(async (doc: any) => doc),
      findDomainsByTenantLean: jest.fn(async () => [verifiedDomain]),
      deleteDomainInTenant: jest.fn(async () => verifiedDomain),
    };

    const service = new TenantService(
      tenantRepoMock,
      {} as any,
      {} as any,
      cacheService,
      new ConfigService({ PLATFORM_BASE_DOMAIN: 'openlms.io' }),
    );

    const pendingTls = await service.checkTlsAllowed('pending.acme.com');
    expect(pendingTls.allowed).toBe(false);

    const verifiedTls = await service.checkTlsAllowed('learn.acme.com');
    expect(verifiedTls.allowed).toBe(true);
    expect(verifiedTls.tenantId).toBe(String(tenantId));

    await expect(
      service.setPrimaryDomain(String(tenantId), String(unverifiedDomain._id)),
    ).rejects.toThrow(BadRequestException);

    const promoted = await service.setPrimaryDomain(
      String(tenantId),
      String(verifiedDomain._id),
    );
    expect(promoted.primaryDomain.is_primary).toBe(true);

    // Cannot delete primary domain
    await expect(
      service.removeCustomDomain(String(tenantId), String(verifiedDomain._id)),
    ).rejects.toThrow(BadRequestException);

    // Non-primary custom domain can be removed
    const removed = await service.removeCustomDomain(
      String(tenantId),
      String(unverifiedDomain._id),
    );
    expect(removed.deleted).toBe(true);
  });
});
