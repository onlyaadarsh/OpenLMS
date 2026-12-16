import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import * as dns from 'node:dns/promises';
import { Types } from 'mongoose';
import {
  AddCustomDomainInput,
  CreateTenantInput,
  DomainType,
  ResolvedTenantContext,
  SslStatus,
  TenantRole,
  TenantStatus,
  UpdateTenantInput,
} from '@openlms/types';
import { CacheService } from '../cache/cache.service';
import { MembershipService } from '../membership/membership.service';
import { ThemeService } from '../theme/theme.service';
import { TenantRepository } from './repository/tenant.repository';
import { TenantDocument } from './schemas/tenant.schema';
import { TenantDomainDocument } from './schemas/tenant-domain.schema';
import { VercelDomainsService } from './vercel-domains.service';

const TENANT_CACHE_TTL_SECONDS = 300;
const RESERVED_SLUGS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'studio',
  'cdn',
  'static',
  'assets',
  'mail',
  'docs',
]);

@Injectable()
export class TenantService {
  constructor(
    private readonly tenantRepository: TenantRepository,
    private readonly membershipService: MembershipService,
    private readonly themeService: ThemeService,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
    @Optional() private readonly vercelDomainsService?: VercelDomainsService,
  ) {}

  private getBaseDomain(): string {
    return (
      this.configService.get<string>('PLATFORM_BASE_DOMAIN') || 'openlms.local'
    ).toLowerCase();
  }

  private toResolvedContext(
    tenant: TenantDocument | Record<string, any>,
    host: string,
  ): ResolvedTenantContext {
    return {
      tenantId: String(tenant._id),
      slug: tenant.slug,
      name: tenant.name,
      host,
      status: tenant.status,
      settings: tenant.settings,
    };
  }

  private normalizeHost(rawHost: string): string {
    return rawHost.trim().toLowerCase().split(':')[0];
  }

  async createTenant(
    ownerUserId: string,
    input: CreateTenantInput,
  ): Promise<{
    tenant: TenantDocument;
    primaryDomain: TenantDomainDocument;
  }> {
    if (RESERVED_SLUGS.has(input.slug)) {
      throw new BadRequestException(`Slug "${input.slug}" is reserved`);
    }

    const existing = await this.tenantRepository.findBySlugLean(input.slug);
    if (existing) {
      throw new ConflictException(`Tenant slug "${input.slug}" is already taken`);
    }

    const tenant = await this.tenantRepository.createTenant({
      name: input.name,
      slug: input.slug,
      owner_user_id: new Types.ObjectId(ownerUserId),
      account_type: input.accountType,
      settings: {
        allowSelfSignup: input.settings?.allowSelfSignup ?? true,
        enableAi: input.settings?.enableAi ?? false,
        defaultCurrency: input.settings?.defaultCurrency ?? 'USD',
        defaultLocale: input.settings?.defaultLocale ?? 'en',
        supportedLocales: input.settings?.supportedLocales ?? ['en'],
      },
    });

    const primaryHost = `${input.slug}.${this.getBaseDomain()}`;
    const primaryDomain = await this.tenantRepository.createDomain({
      tenant_id: tenant._id,
      host: primaryHost,
      type: DomainType.SUBDOMAIN,
      is_primary: true,
      dns_verified: true,
      ssl_status: SslStatus.ACTIVE,
    });

    await this.membershipService.ensureMembership({
      tenantId: String(tenant._id),
      userId: ownerUserId,
      roles: [TenantRole.TENANT_OWNER],
    });

    const defaultTheme = await this.themeService.provisionDefaultTheme(
      String(tenant._id),
      input.name,
    );
    tenant.active_theme_id = defaultTheme._id;
    await this.tenantRepository.saveTenant(tenant);

    await this.invalidateTenantCaches(String(tenant._id), tenant.slug, [
      primaryHost,
    ]);

    return { tenant, primaryDomain };
  }

  async resolveByHost(rawHost: string): Promise<ResolvedTenantContext | null> {
    const host = this.normalizeHost(rawHost);
    if (!host) return null;

    return this.cacheService.getOrSet<ResolvedTenantContext>(
      `tenant:host:${host}`,
      TENANT_CACHE_TTL_SECONDS,
      async () => {
        const domain = await this.tenantRepository.findDomainByHostLean(host);
        if (domain) {
          if (
            domain.type === DomainType.CUSTOM &&
            domain.dns_verified !== true
          ) {
            return null;
          }
          const tenant = await this.tenantRepository.findByIdLean(
            String(domain.tenant_id),
          );
          if (tenant && tenant.status !== TenantStatus.SUSPENDED) {
            return this.toResolvedContext(tenant, host);
          }
          return null;
        }

        const baseDomain = this.getBaseDomain();
        let candidateSlug: string | null = null;
        if (host.endsWith(`.${baseDomain}`)) {
          candidateSlug = host.slice(0, -(baseDomain.length + 1));
        } else if (host.endsWith('.localhost')) {
          candidateSlug = host.slice(0, -'.localhost'.length);
        }

        if (!candidateSlug || candidateSlug.includes('.')) {
          return null;
        }

        const tenant = await this.tenantRepository.findBySlugLean(candidateSlug);
        if (!tenant || tenant.status === TenantStatus.SUSPENDED) {
          return null;
        }
        return this.toResolvedContext(tenant, host);
      },
    );
  }

  async resolveBySlug(slug: string): Promise<ResolvedTenantContext | null> {
    const normalized = slug.trim().toLowerCase();
    return this.cacheService.getOrSet<ResolvedTenantContext>(
      `tenant:slug:${normalized}`,
      TENANT_CACHE_TTL_SECONDS,
      async () => {
        const tenant = await this.tenantRepository.findBySlugLean(normalized);
        if (!tenant || tenant.status === TenantStatus.SUSPENDED) {
          return null;
        }
        return this.toResolvedContext(
          tenant,
          `${tenant.slug}.${this.getBaseDomain()}`,
        );
      },
    );
  }

  async resolveById(tenantId: string): Promise<ResolvedTenantContext | null> {
    if (!Types.ObjectId.isValid(tenantId)) return null;

    return this.cacheService.getOrSet<ResolvedTenantContext>(
      `tenant:id:${tenantId}`,
      TENANT_CACHE_TTL_SECONDS,
      async () => {
        const tenant = await this.tenantRepository.findByIdLean(tenantId);
        if (!tenant || tenant.status === TenantStatus.SUSPENDED) {
          return null;
        }
        return this.toResolvedContext(
          tenant,
          `${tenant.slug}.${this.getBaseDomain()}`,
        );
      },
    );
  }

  async getTenantDetails(tenantId: string) {
    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    const domains =
      await this.tenantRepository.findDomainsByTenantLean(tenantId);

    const expectedSubdomainHost = `${tenant.slug}.${this.getBaseDomain()}`;
    const staleSubdomains = domains.filter(
      (d) =>
        d.type === DomainType.SUBDOMAIN &&
        String(d.host).toLowerCase() !== expectedSubdomainHost,
    );

    if (
      staleSubdomains.length > 0 &&
      typeof this.tenantRepository.updateSubdomainHost === 'function'
    ) {
      const existingTarget = await this.tenantRepository.findDomainByHostLean(
        expectedSubdomainHost,
      );
      if (!existingTarget) {
        const primaryStale = staleSubdomains[0];
        const previousHost = String(primaryStale.host);
        await this.tenantRepository
          .updateSubdomainHost(String(primaryStale._id), expectedSubdomainHost)
          .catch(() => undefined);
        primaryStale.host = expectedSubdomainHost;
        await this.invalidateTenantCaches(tenantId, tenant.slug, [
          previousHost,
          expectedSubdomainHost,
        ]);
      }
    }

    const vercelEnabled = Boolean(this.vercelDomainsService?.isEnabled());
    return {
      tenant,
      domains,
      cnameTarget: vercelEnabled
        ? 'cname.vercel-dns.com'
        : `cname.${this.getBaseDomain()}`,
      providerMode: vercelEnabled ? ('vercel' as const) : ('caddy' as const),
    };
  }

  async updateTenant(tenantId: string, input: UpdateTenantInput) {
    const tenant = await this.tenantRepository.findByIdDoc(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    if (input.name !== undefined) tenant.name = input.name;
    if (input.accountType !== undefined) tenant.account_type = input.accountType;
    if (input.settings) {
      tenant.settings = {
        ...tenant.settings,
        ...input.settings,
      };
    }

    const saved = await this.tenantRepository.saveTenant(tenant);
    const domains =
      await this.tenantRepository.findDomainsByTenantLean(tenantId);
    await this.invalidateTenantCaches(
      tenantId,
      tenant.slug,
      domains.map((d) => String(d.host)),
    );
    return saved;
  }

  async addCustomDomain(tenantId: string, input: AddCustomDomainInput) {
    const host = this.normalizeHost(input.host);
    const existing = await this.tenantRepository.findDomainByHostLean(host);
    if (existing) {
      throw new ConflictException(`Domain "${host}" is already registered`);
    }

    const vercelEnabled = Boolean(this.vercelDomainsService?.isEnabled());
    const vercelSync = vercelEnabled
      ? await this.vercelDomainsService!.addDomainToProject(host)
      : null;

    const verificationToken = `openlms-verify=${randomBytes(12).toString('hex')}`;
    const cnameTarget =
      vercelSync?.cnameTarget || `cname.${this.getBaseDomain()}`;

    const created = await this.tenantRepository.createDomain({
      tenant_id: new Types.ObjectId(tenantId),
      host,
      type: DomainType.CUSTOM,
      is_primary: false,
      verification_token: verificationToken,
      dns_verified: false,
      ssl_status: SslStatus.PENDING,
      ...(vercelSync
        ? {
            cname_target: cnameTarget,
            external_challenges: vercelSync.externalChallenges,
          }
        : {}),
    });

    return {
      domain: created,
      providerMode: vercelEnabled ? ('vercel' as const) : ('caddy' as const),
      dnsInstructions: {
        cnameTarget,
        txtRecordName: `_openlms.${host}`,
        txtRecordValue: verificationToken,
        externalChallenges: vercelSync?.externalChallenges ?? [],
      },
    };
  }

  async verifyCustomDomain(tenantId: string, domainId: string) {
    const domain = await this.tenantRepository.findDomainByIdAndTenant(
      tenantId,
      domainId,
    );

    if (!domain) {
      throw new NotFoundException('Domain record not found');
    }

    let verified = false;
    try {
      const txtRecords = await dns.resolveTxt(`_openlms.${domain.host}`);
      const flattened = txtRecords.map((parts) => parts.join(''));
      verified = flattened.includes(domain.verification_token || '');
    } catch {
      verified = false;
    }

    if (!verified) {
      throw new BadRequestException(
        `TXT record "_openlms.${domain.host}" does not match expected verification token`,
      );
    }

    if (this.vercelDomainsService?.isEnabled()) {
      const vercelVerify = await this.vercelDomainsService.verifyDomainOnProject(
        domain.host,
      );
      domain.cname_target = vercelVerify.cnameTarget;
      domain.external_challenges = vercelVerify.externalChallenges;

      if (!vercelVerify.verified) {
        await this.tenantRepository.saveDomain(domain);
        throw new BadRequestException(
          `Vercel domain verification is pending for "${domain.host}". Add the required Vercel TXT record and retry.`,
        );
      }

      if (vercelVerify.misconfigured) {
        domain.external_challenges = undefined;
        await this.tenantRepository.saveDomain(domain);
        throw new BadRequestException(
          `Domain ownership verified, but DNS CNAME for "${domain.host}" does not point to "${vercelVerify.cnameTarget}" yet.`,
        );
      }
    }

    domain.dns_verified = true;
    domain.ssl_status = SslStatus.ACTIVE;
    domain.external_challenges = undefined;
    await this.tenantRepository.saveDomain(domain);
    await Promise.all([
      this.cacheService.del(`tenant:host:${domain.host}`),
      this.cacheService.del(`tenant:tls:${domain.host}`),
    ]);

    return { verified: true, domain };
  }

  async setPrimaryDomain(tenantId: string, domainId: string) {
    const domain = await this.tenantRepository.findDomainByIdAndTenant(
      tenantId,
      domainId,
    );
    if (!domain) {
      throw new NotFoundException('Domain record not found');
    }
    if (domain.type === DomainType.CUSTOM && !domain.dns_verified) {
      throw new BadRequestException(
        'Verify DNS ownership before promoting a custom domain to primary',
      );
    }

    await this.tenantRepository.clearPrimaryFlags(tenantId);
    domain.is_primary = true;
    await this.tenantRepository.saveDomain(domain);

    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    const domains =
      await this.tenantRepository.findDomainsByTenantLean(tenantId);
    if (tenant) {
      await this.invalidateTenantCaches(
        tenantId,
        tenant.slug,
        domains.map((d) => String(d.host)),
      );
    }

    return { primaryDomain: domain };
  }

  async removeCustomDomain(tenantId: string, domainId: string) {
    const domain = await this.tenantRepository.findDomainByIdAndTenant(
      tenantId,
      domainId,
    );
    if (!domain) {
      throw new NotFoundException('Domain record not found');
    }
    if (domain.type === DomainType.SUBDOMAIN) {
      throw new BadRequestException(
        'Default workspace subdomain cannot be deleted',
      );
    }
    if (domain.is_primary) {
      throw new BadRequestException(
        'Promote another verified domain to primary before removing this domain',
      );
    }

    if (this.vercelDomainsService?.isEnabled()) {
      await this.vercelDomainsService.removeDomainFromProject(domain.host);
    }

    await this.tenantRepository.deleteDomainInTenant(tenantId, domainId);
    await Promise.all([
      this.cacheService.del(`tenant:host:${domain.host}`),
      this.cacheService.del(`tenant:tls:${domain.host}`),
    ]);

    return { deleted: true, domainId };
  }

  async checkTlsAllowed(
    rawHost: string,
  ): Promise<{ allowed: boolean; host: string; tenantId?: string }> {
    const host = this.normalizeHost(rawHost);
    if (!host) {
      return { allowed: false, host };
    }

    return this.cacheService.getOrSet(
      `tenant:tls:${host}`,
      TENANT_CACHE_TTL_SECONDS,
      async () => {
        const resolved = await this.resolveByHost(host);
        if (!resolved) {
          return { allowed: false, host };
        }
        return {
          allowed: true,
          host,
          tenantId: resolved.tenantId,
        };
      },
    );
  }

  private async invalidateTenantCaches(
    tenantId: string,
    slug: string,
    hosts: string[],
  ) {
    await Promise.all([
      this.cacheService.del(`tenant:id:${tenantId}`),
      this.cacheService.del(`tenant:slug:${slug}`),
      this.cacheService.del(`tenant:host:${slug}.localhost`),
      this.cacheService.del(`tenant:host:${slug}.${this.getBaseDomain()}`),
      ...hosts.map((host) => this.cacheService.del(`tenant:host:${host}`)),
      ...hosts.map((host) => this.cacheService.del(`tenant:tls:${host}`)),
    ]);
  }
}
