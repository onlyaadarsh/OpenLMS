import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
  getPlanEntitlements,
  isVercelEdgePlan,
  normalizePlanKey,
  PlanEntitlements,
  ResolvedTenantContext,
  SslStatus,
  TenantPlan,
  TenantRole,
  TenantStatus,
  TenantSuspensionReason,
  TenantUsageSummary,
  TenantSubscriptionSummary,
  WorkspaceAcademyQuota,
  WorkspaceQuotasSummary,
  UpdateTenantInput,
  WorkspaceSummary,
} from '@openlms/types';
import { CacheService } from '../cache/cache.service';
import { MembershipService } from '../membership/membership.service';
import { PlanCatalogService } from '../platform-plans/plan-catalog.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { ThemeService } from '../theme/theme.service';
import { UserRepository } from '../user/repository/user.repository';
import { CloudflareDomainsService } from './cloudflare-domains.service';
import { TenantRepository } from './repository/tenant.repository';
import { TenantDocument } from './schemas/tenant.schema';
import { TenantDomainDocument } from './schemas/tenant-domain.schema';
import { VercelDomainsService } from './vercel-domains.service';
import { MonthlyActiveStudentService } from './monthly-active-student.service';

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
  'cname',
  'login',
  'onboarding',
  'workspace',
  'dashboard',
  'verify',
  'pricing',
  'site',
  'sites',
  'robots.txt',
  'sitemap.xml',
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
    @Optional()
    private readonly cloudflareDomainsService?: CloudflareDomainsService,
    @Optional() private readonly userRepository?: UserRepository,
    @Optional() private readonly planCatalogService?: PlanCatalogService,
    @Optional() private readonly subscriptionService?: SubscriptionService,
    @Optional()
    private readonly monthlyActiveStudentService?: MonthlyActiveStudentService,
  ) {}

  isSaasPlansEnabled(): boolean {
    const raw =
      this.configService.get<string>('SAAS_PLANS_ENABLED') ??
      process.env.SAAS_PLANS_ENABLED;
    if (raw !== undefined && raw !== '') {
      return String(raw).toLowerCase() === 'true';
    }
    return process.env.NODE_ENV === 'test';
  }

  isCustomDomainsEnabled(): boolean {
    const raw =
      this.configService.get<string>('CUSTOM_DOMAINS_ENABLED') ??
      process.env.CUSTOM_DOMAINS_ENABLED;
    if (raw !== undefined && raw !== '') {
      return String(raw).toLowerCase() === 'true';
    }
    return process.env.NODE_ENV === 'test';
  }

  isVercelEdgeRoutingEnabled(): boolean {
    const raw =
      this.configService.get<string>('VERCEL_EDGE_ROUTING_ENABLED') ??
      process.env.VERCEL_EDGE_ROUTING_ENABLED;
    if (raw !== undefined && raw !== '') {
      return String(raw).toLowerCase() === 'true';
    }
    return Boolean(this.vercelDomainsService?.isEnabled());
  }

  private getConfiguredCnameTarget(useVercel: boolean): string {
    if (useVercel) {
      const vercelTarget = (
        this.configService.get<string>('VERCEL_CNAME_TARGET') ||
        this.configService.get<string>('CLOUDFLARE_VERCEL_CNAME_TARGET') ||
        process.env.VERCEL_CNAME_TARGET ||
        process.env.CLOUDFLARE_VERCEL_CNAME_TARGET ||
        'cname.vercel-dns.com'
      )
        .trim()
        .replace(/\.$/, '');
      return vercelTarget || 'cname.vercel-dns.com';
    }

    const customTarget = (
      this.configService.get<string>('CUSTOM_DOMAIN_CNAME_TARGET') ||
      process.env.CUSTOM_DOMAIN_CNAME_TARGET ||
      ''
    )
      .trim()
      .replace(/\.$/, '');
    return customTarget || `cname.${this.getBaseDomain()}`;
  }

  private getBaseDomain(): string {
    return (
      this.configService.get<string>('PLATFORM_BASE_DOMAIN') || 'openlms.local'
    ).toLowerCase();
  }

  getTxtRecordPrefix(): string {
    const raw = (
      this.configService.get<string>('CUSTOM_DOMAIN_TXT_PREFIX') ||
      process.env.CUSTOM_DOMAIN_TXT_PREFIX ||
      'openlms'
    )
      .trim()
      .toLowerCase()
      .replace(/^_+/, '')
      .replace(/[^a-z0-9-]/g, '');
    return raw || 'openlms';
  }

  private resolveTxtPrefixFromToken(token?: string): string {
    const match = /^([a-z0-9-]+)-verify=/i.exec(String(token || '').trim());
    if (match?.[1]) {
      return match[1].toLowerCase();
    }
    return this.getTxtRecordPrefix();
  }

  private getShowcaseDemoHosts(): Set<string> {
    const raw =
      this.configService.get<string>('SHOWCASE_DEMO_HOSTS') ||
      process.env.SHOWCASE_DEMO_HOSTS ||
      'openlms.billionlogic.com';
    return new Set(
      raw
        .split(',')
        .map((h) => this.normalizeHost(h))
        .filter(Boolean),
    );
  }

  private async resolveCatalogPlan(
    plan?: string | null,
  ): Promise<PlanEntitlements> {
    if (this.planCatalogService) {
      return this.planCatalogService.getPlanEntitlements(plan);
    }
    return getPlanEntitlements(plan);
  }

  private async isEdgeHostingPlan(plan?: string | null): Promise<boolean> {
    if (this.planCatalogService) {
      return this.planCatalogService.isVercelEdgePlan(plan);
    }
    return isVercelEdgePlan(plan);
  }

  private async shouldUseVercelForPlan(
    plan?: string | TenantPlan | null,
  ): Promise<boolean> {
    if (
      !this.isVercelEdgeRoutingEnabled() ||
      !this.vercelDomainsService?.isEnabled()
    ) {
      return false;
    }
    return this.isEdgeHostingPlan(plan);
  }

  private async resolveDefaultPlanKey(): Promise<string> {
    if (this.planCatalogService) {
      return this.planCatalogService.getDefaultPlanKey();
    }
    return TenantPlan.DEMO;
  }

  private toResolvedContext(
    tenant: TenantDocument | Record<string, any>,
    host: string,
  ): ResolvedTenantContext {
    const tenantDoc: Record<string, any> = tenant;
    return {
      tenantId: String(tenantDoc._id),
      slug: tenantDoc.slug,
      name: tenantDoc.name,
      host,
      plan: normalizePlanKey(tenantDoc.plan),
      status: tenantDoc.status,
      ...(tenantDoc.suspended_reason
        ? {
            suspendedReason:
              tenantDoc.suspended_reason as TenantSuspensionReason,
          }
        : {}),
      settings: tenantDoc.settings,
    };
  }

  private async getEffectiveUserPlan(
    userDoc?: Record<string, any> | null,
  ): Promise<string> {
    if (userDoc?._id && this.subscriptionService) {
      const subscription = await this.subscriptionService.findByOwner(
        String(userDoc._id),
      );
      if (subscription) {
        const periodEnd = subscription.current_period_end
          ? new Date(subscription.current_period_end)
          : null;
        const stillPaidThrough = !periodEnd || periodEnd.getTime() > Date.now();
        if (
          stillPaidThrough &&
          ['active', 'cancelled'].includes(String(subscription.status))
        ) {
          return normalizePlanKey(subscription.plan_id);
        }
        return this.resolveDefaultPlanKey();
      }
    }

    const expiresAt = userDoc?.entitled_plan_expires_at
      ? new Date(userDoc.entitled_plan_expires_at)
      : null;
    if (expiresAt && expiresAt.getTime() <= Date.now()) {
      return this.resolveDefaultPlanKey();
    }
    const rawKey = normalizePlanKey(userDoc?.entitled_plan);
    const resolved = await this.resolveCatalogPlan(rawKey);
    return resolved.plan;
  }

  private normalizeHost(rawHost: string): string {
    return rawHost.trim().toLowerCase().split(':')[0];
  }

  async createTenant(
    ownerUserId: string,
    input: CreateTenantInput,
    options?: {
      plan?: string;
      requestOriginHost?: string;
    },
  ): Promise<{
    tenant: TenantDocument;
    primaryDomain: TenantDomainDocument;
  }> {
    if (RESERVED_SLUGS.has(input.slug)) {
      throw new BadRequestException(`Slug "${input.slug}" is reserved`);
    }

    const existing = await this.tenantRepository.findBySlugLean(input.slug);
    if (existing) {
      throw new ConflictException(
        `Tenant slug "${input.slug}" is already taken`,
      );
    }

    const originHost = options?.requestOriginHost
      ? this.normalizeHost(options.requestOriginHost)
      : '';
    const isDemoOrigin =
      originHost.length > 0 && this.getShowcaseDemoHosts().has(originHost);

    const ownerDoc =
      !isDemoOrigin &&
      this.userRepository &&
      typeof this.userRepository.findByIdLean === 'function'
        ? await this.userRepository.findByIdLean(ownerUserId)
        : null;

    const inheritedPlan: string | undefined =
      options?.plan ??
      (ownerDoc ? await this.getEffectiveUserPlan(ownerDoc) : undefined);

    const defaultPlanKey = await this.resolveDefaultPlanKey();
    const accountEntitlements = isDemoOrigin
      ? await this.resolveCatalogPlan(defaultPlanKey)
      : await this.resolveCatalogPlan(inheritedPlan ?? defaultPlanKey);
    const assignedPlan = accountEntitlements.plan;

    if (this.isSaasPlansEnabled() && !isDemoOrigin) {
      await this.reconcileOwnerWorkspaces(ownerUserId, {
        plan: assignedPlan,
      });
    }

    if (
      this.isSaasPlansEnabled() &&
      typeof this.tenantRepository.countTenantsByOwner === 'function'
    ) {
      const currentOwnedCount = await this.tenantRepository.countTenantsByOwner(
        ownerUserId,
      );
      if (currentOwnedCount >= accountEntitlements.maxAcademies) {
        throw new ForbiddenException({
          message: `Academy limit reached (${currentOwnedCount}/${accountEntitlements.maxAcademies}) on your ${accountEntitlements.label} plan. Upgrade your account plan to create another academy.`,
          code: 'PLAN_LIMIT_REACHED',
          limitType: 'academies',
          plan: accountEntitlements.plan,
          currentCount: currentOwnedCount,
          maxAllowed: accountEntitlements.maxAcademies,
        });
      }
    }

    const edgePlanEnabled =
      this.isVercelEdgeRoutingEnabled() && accountEntitlements.edgeHosting;
    const useVercelOnCreate =
      edgePlanEnabled && Boolean(this.vercelDomainsService?.isEnabled());
    const tenant = await this.tenantRepository.createTenant({
      name: input.name,
      slug: input.slug,
      owner_user_id: new Types.ObjectId(ownerUserId),
      account_type: input.accountType,
      plan: assignedPlan,
      edge_routing_provider: edgePlanEnabled ? 'vercel' : 'vps',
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

    if (useVercelOnCreate) {
      await this.syncProEdgeRouting(tenant, primaryHost);
    }

    await this.invalidateTenantCaches(String(tenant._id), tenant.slug, [
      primaryHost,
    ]);

    return { tenant, primaryDomain };
  }

  private async syncProEdgeRouting(
    tenant: TenantDocument,
    subdomainHost: string,
  ): Promise<void> {
    if (this.cloudflareDomainsService?.isEnabled()) {
      const dnsSync =
        await this.cloudflareDomainsService.ensureVercelEdgeSubdomain(
          subdomainHost,
        );
      if (dnsSync?.recordId) {
        tenant.cloudflare_dns_record_id = dnsSync.recordId;
      }
    }
    if (this.vercelDomainsService?.isEnabled()) {
      await this.vercelDomainsService
        .addDomainToProject(subdomainHost)
        .catch(() => undefined);
    }
    tenant.edge_routing_provider = 'vercel';
    await this.tenantRepository.saveTenant(tenant);
  }

  async applyPlanChange(
    tenantId: string,
    targetPlan: string,
    expiresAt?: Date,
    statusUpdate?: {
      status: TenantStatus;
      suspendedReason?: TenantSuspensionReason;
    },
  ): Promise<TenantDocument> {
    const tenant = await this.tenantRepository.findByIdDoc(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    const normalizedTarget = (await this.resolveCatalogPlan(targetPlan)).plan;
    const previousUseVercel =
      tenant.status !== TenantStatus.SUSPENDED &&
      (await this.shouldUseVercelForPlan(tenant.plan));
    const nextSuspended = statusUpdate?.status === TenantStatus.SUSPENDED;
    const nextUseVercel =
      !nextSuspended && (await this.shouldUseVercelForPlan(normalizedTarget));
    const subdomainHost = `${tenant.slug}.${this.getBaseDomain()}`;

    tenant.plan = normalizedTarget;
    if (expiresAt) {
      tenant.plan_expires_at = expiresAt;
    }
    if (statusUpdate) {
      tenant.status = statusUpdate.status;
      tenant.suspended_reason =
        statusUpdate.status === TenantStatus.SUSPENDED
          ? statusUpdate.suspendedReason || 'plan_limit'
          : undefined;
    }

    if (nextUseVercel) {
      await this.syncProEdgeRouting(tenant, subdomainHost);
      const domains = await this.tenantRepository.findDomainsByTenantLean(
        tenantId,
      );
      for (const dom of domains) {
        if (
          dom.type === DomainType.CUSTOM &&
          this.vercelDomainsService?.isEnabled()
        ) {
          await this.vercelDomainsService
            .addDomainToProject(String(dom.host))
            .catch(() => undefined);
        }
      }
    } else {
      if (previousUseVercel) {
        if (this.vercelDomainsService?.isEnabled()) {
          await this.vercelDomainsService
            .removeDomainFromProject(subdomainHost)
            .catch(() => undefined);
        }
        if (tenant.cloudflare_dns_record_id) {
          await this.cloudflareDomainsService?.removeDnsRecord(
            tenant.cloudflare_dns_record_id,
          );
          tenant.cloudflare_dns_record_id = undefined;
        }
      }
      tenant.edge_routing_provider = 'vps';
      await this.tenantRepository.saveTenant(tenant);
    }

    const domains = await this.tenantRepository.findDomainsByTenantLean(
      tenantId,
    );
    await this.invalidateTenantCaches(
      tenantId,
      tenant.slug,
      domains.map((d) => String(d.host)),
    );

    return tenant;
  }

  async reconcileOwnerWorkspaces(
    ownerUserId: string,
    options?: {
      plan?: string;
      expiresAt?: Date;
      activateTenantId?: string;
    },
  ): Promise<void> {
    const fetchAll =
      typeof this.tenantRepository.findByOwnerAllLean === 'function'
        ? this.tenantRepository.findByOwnerAllLean(ownerUserId)
        : typeof this.tenantRepository.findByOwnerLean === 'function'
        ? this.tenantRepository.findByOwnerLean(ownerUserId)
        : null;

    if (!fetchAll) {
      return;
    }

    const [ownedTenants, ownerDoc] = await Promise.all([
      fetchAll,
      !options?.plan &&
      this.userRepository &&
      typeof this.userRepository.findByIdLean === 'function'
        ? this.userRepository.findByIdLean(ownerUserId)
        : Promise.resolve(null),
    ]);

    if (ownedTenants.length === 0) {
      return;
    }

    const defaultPlanKey = await this.resolveDefaultPlanKey();
    const targetPlan = options?.plan
      ? (await this.resolveCatalogPlan(options.plan)).plan
      : ownerDoc
      ? await this.getEffectiveUserPlan(ownerDoc)
      : defaultPlanKey;

    const eligible = ownedTenants.filter(
      (t) =>
        !(
          t.status === TenantStatus.SUSPENDED && t.suspended_reason === 'admin'
        ),
    );

    if (!this.isSaasPlansEnabled()) {
      for (const t of eligible) {
        const wasPlanPaused =
          t.status === TenantStatus.SUSPENDED &&
          t.suspended_reason === 'plan_limit';
        if (wasPlanPaused) {
          await this.applyPlanChange(
            String(t._id),
            options?.plan ?? normalizePlanKey(t.plan),
            options?.expiresAt,
            {
              status: TenantStatus.ACTIVE,
            },
          );
        } else if (
          options?.plan &&
          t.status !== TenantStatus.SUSPENDED &&
          (normalizePlanKey(t.plan) !== targetPlan || options?.expiresAt)
        ) {
          await this.applyPlanChange(
            String(t._id),
            targetPlan,
            options?.expiresAt,
          );
        }
      }
      return;
    }

    const targetEntitlements = await this.resolveCatalogPlan(targetPlan);
    const maxActive = targetEntitlements.maxAcademies;

    const prioritized = [...eligible].sort((a, b) => {
      if (options?.activateTenantId) {
        const aReq = String(a._id) === options.activateTenantId;
        const bReq = String(b._id) === options.activateTenantId;
        if (aReq !== bReq) return aReq ? -1 : 1;
      }
      const aActive = a.status !== TenantStatus.SUSPENDED ? 0 : 1;
      const bActive = b.status !== TenantStatus.SUSPENDED ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (aTime !== bTime) return aTime - bTime;
      return String(a._id).localeCompare(String(b._id));
    });

    for (let idx = 0; idx < prioritized.length; idx += 1) {
      const tenant = prioritized[idx];
      const shouldBeActive = idx < maxActive;
      const desiredStatus = shouldBeActive
        ? TenantStatus.ACTIVE
        : TenantStatus.SUSPENDED;
      const desiredReason: TenantSuspensionReason | undefined = shouldBeActive
        ? undefined
        : 'plan_limit';

      const currentStatus =
        (tenant.status as TenantStatus) || TenantStatus.ACTIVE;
      const currentReason = tenant.suspended_reason as
        | TenantSuspensionReason
        | undefined;
      const currentPlan = normalizePlanKey(tenant.plan);

      const needsChange =
        currentStatus !== desiredStatus ||
        (desiredStatus === TenantStatus.SUSPENDED &&
          currentReason !== desiredReason) ||
        (desiredStatus === TenantStatus.ACTIVE && Boolean(currentReason)) ||
        currentPlan !== targetPlan ||
        Boolean(options?.expiresAt);

      if (needsChange) {
        await this.applyPlanChange(
          String(tenant._id),
          targetPlan,
          options?.expiresAt,
          {
            status: desiredStatus,
            suspendedReason: desiredReason,
          },
        );
      }
    }
  }

  async syncOwnerTenantsPlan(
    ownerUserId: string,
    targetPlan: string,
    expiresAt?: Date,
  ): Promise<void> {
    await this.reconcileOwnerWorkspaces(ownerUserId, {
      plan: targetPlan,
      expiresAt,
    });
  }

  async activateOwnedWorkspace(
    ownerUserId: string,
    tenantId: string,
  ): Promise<{ activated: boolean; tenantId: string }> {
    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    if (!tenant) {
      throw new NotFoundException('Academy workspace not found');
    }
    if (String(tenant.owner_user_id || '') !== ownerUserId) {
      throw new ForbiddenException(
        'Only the academy account owner can change active academy slots',
      );
    }
    if (
      tenant.status === TenantStatus.SUSPENDED &&
      tenant.suspended_reason === 'admin'
    ) {
      throw new ForbiddenException(
        'This academy has been suspended by an administrator',
      );
    }

    await this.reconcileOwnerWorkspaces(ownerUserId, {
      activateTenantId: tenantId,
    });

    return { activated: true, tenantId };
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
          const resolvedTenant = await this.ensureTenantPlanSynced(tenant);
          if (
            resolvedTenant &&
            resolvedTenant.status !== TenantStatus.SUSPENDED
          ) {
            return this.toResolvedContext(resolvedTenant, host);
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

        const rawTenant = await this.tenantRepository.findBySlugLean(
          candidateSlug,
        );
        const tenant = await this.ensureTenantPlanSynced(rawTenant);
        if (!tenant || tenant.status === TenantStatus.SUSPENDED) {
          return null;
        }
        return this.toResolvedContext(tenant, host);
      },
    );
  }

  private async ensureTenantPlanSynced(
    tenant: Record<string, any> | null,
  ): Promise<Record<string, any> | null> {
    if (
      !tenant ||
      !this.isSaasPlansEnabled() ||
      !tenant.owner_user_id ||
      !this.userRepository ||
      typeof this.userRepository.findByIdLean !== 'function'
    ) {
      return tenant;
    }
    const ownerDoc = await this.userRepository.findByIdLean(
      String(tenant.owner_user_id),
    );
    if (!ownerDoc) return tenant;
    const ownerPlan = await this.getEffectiveUserPlan(ownerDoc);
    if (normalizePlanKey(tenant.plan) !== ownerPlan) {
      await this.reconcileOwnerWorkspaces(String(tenant.owner_user_id), {
        plan: ownerPlan,
      });
      return this.tenantRepository.findByIdLean(String(tenant._id));
    }
    return tenant;
  }

  async getPausedTenantSummary(params: {
    host?: string;
    slug?: string;
  }): Promise<ResolvedTenantContext | null> {
    if (params.host) {
      const host = this.normalizeHost(params.host);
      if (!host) return null;
      const domain = await this.tenantRepository.findDomainByHostLean(host);
      let tenant: Record<string, any> | null = null;
      if (domain) {
        if (domain.type === DomainType.CUSTOM && domain.dns_verified !== true) {
          return null;
        }
        tenant = await this.tenantRepository.findByIdLean(
          String(domain.tenant_id),
        );
      } else {
        const baseDomain = this.getBaseDomain();
        let candidateSlug: string | null = null;
        if (host.endsWith(`.${baseDomain}`)) {
          candidateSlug = host.slice(0, -(baseDomain.length + 1));
        } else if (host.endsWith('.localhost')) {
          candidateSlug = host.slice(0, -'.localhost'.length);
        }
        if (candidateSlug && !candidateSlug.includes('.')) {
          tenant = await this.tenantRepository.findBySlugLean(candidateSlug);
        }
      }
      if (tenant && tenant.status === TenantStatus.SUSPENDED) {
        return this.toResolvedContext(tenant, host);
      }
      return null;
    }

    if (params.slug) {
      const normalized = params.slug.trim().toLowerCase();
      const tenant = await this.tenantRepository.findBySlugLean(normalized);
      if (tenant && tenant.status === TenantStatus.SUSPENDED) {
        return this.toResolvedContext(
          tenant,
          `${tenant.slug}.${this.getBaseDomain()}`,
        );
      }
    }
    return null;
  }

  async resolveBySlug(slug: string): Promise<ResolvedTenantContext | null> {
    const normalized = slug.trim().toLowerCase();
    return this.cacheService.getOrSet<ResolvedTenantContext>(
      `tenant:slug:${normalized}`,
      TENANT_CACHE_TTL_SECONDS,
      async () => {
        const rawTenant = await this.tenantRepository.findBySlugLean(
          normalized,
        );
        const tenant = await this.ensureTenantPlanSynced(rawTenant);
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
        const rawTenant = await this.tenantRepository.findByIdLean(tenantId);
        const tenant = await this.ensureTenantPlanSynced(rawTenant);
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

  async resolveEffectiveTenantPlan(
    tenant: Record<string, any>,
  ): Promise<string> {
    if (
      tenant.owner_user_id &&
      this.userRepository &&
      typeof this.userRepository.findByIdLean === 'function'
    ) {
      const ownerDoc = await this.userRepository.findByIdLean(
        String(tenant.owner_user_id),
      );
      if (ownerDoc) {
        return this.getEffectiveUserPlan(ownerDoc);
      }
    }
    return (await this.resolveCatalogPlan(tenant.plan)).plan;
  }

  async getTenantUsage(tenantId: string): Promise<TenantUsageSummary> {
    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    const plan = await this.resolveEffectiveTenantPlan(tenant);
    const entitlements = await this.resolveCatalogPlan(plan);
    const vercelForTenant = await this.shouldUseVercelForPlan(plan);
    const [coursesCount, videosCount, videoStorageBytes, domains] =
      await Promise.all([
        typeof this.tenantRepository.countCoursesByTenant === 'function'
          ? this.tenantRepository.countCoursesByTenant(tenantId)
          : Promise.resolve(0),
        typeof this.tenantRepository.countVideosByTenant === 'function'
          ? this.tenantRepository.countVideosByTenant(tenantId)
          : Promise.resolve(0),
        typeof this.tenantRepository.sumVideoStorageBytesByTenant === 'function'
          ? this.tenantRepository.sumVideoStorageBytesByTenant(tenantId)
          : Promise.resolve(0),
        this.tenantRepository.findDomainsByTenantLean(tenantId),
      ]);

    const primaryDomain = domains.find((d) => d.is_primary) || domains[0];
    const primaryHost = primaryDomain
      ? String(primaryDomain.host)
      : `${tenant.slug}.${this.getBaseDomain()}`;
    const protocol =
      primaryHost.endsWith('.local') || primaryHost === 'localhost'
        ? 'http'
        : 'https';

    return {
      tenantId: String(tenant._id),
      slug: tenant.slug,
      name: tenant.name,
      saasPlansEnabled: this.isSaasPlansEnabled(),
      customDomainsEnabled: this.isCustomDomainsEnabled(),
      vercelEdgeRoutingEnabled: this.isVercelEdgeRoutingEnabled(),
      plan,
      entitlements,
      usage: {
        coursesCount,
        videosCount,
        videoStorageBytes,
      },
      routing: {
        hostingTarget: vercelForTenant ? 'vercel' : 'vps',
        primaryHost,
        primaryUrl: `${protocol}://${primaryHost}`,
      },
    };
  }

  async getWorkspaceQuotas(ownerId: string): Promise<WorkspaceQuotasSummary> {
    const owner = await this.userRepository?.findByIdLean(ownerId);
    if (!owner) {
      throw new NotFoundException('Account owner not found');
    }

    const [subscription, tenants] = await Promise.all([
      this.subscriptionService?.findByOwner(ownerId) || null,
      this.tenantRepository.findByOwnerAllLean(ownerId),
    ]);
    if (
      tenants.length === 0 &&
      (await this.membershipService.listUserMemberships(ownerId)).length > 0
    ) {
      throw new ForbiddenException(
        'Only the account owner can view account-wide quotas',
      );
    }
    const subscriptionPeriodEnd = subscription?.current_period_end
      ? new Date(subscription.current_period_end)
      : null;
    const subscriptionIsActive =
      Boolean(subscription) &&
      ['active', 'cancelled'].includes(String(subscription?.status)) &&
      (!subscriptionPeriodEnd || subscriptionPeriodEnd.getTime() > Date.now());
    const planId = await this.getEffectiveUserPlan(owner);
    const entitlements = await this.resolveCatalogPlan(planId);
    const extraStudentPacks = subscriptionIsActive
      ? Number(subscription?.extra_student_packs || 0)
      : 0;

    const academies = await Promise.all(
      tenants.map(async (tenant): Promise<WorkspaceAcademyQuota> => {
        const tenantId = String(tenant._id);
        const [coursesUsed, videosUsed, videoStorageUsedBytes, studentUsage] =
          await Promise.all([
            this.tenantRepository.countCoursesByTenant(tenantId),
            this.tenantRepository.countVideosByTenant(tenantId),
            typeof this.tenantRepository.sumVideoStorageBytesByTenant ===
            'function'
              ? this.tenantRepository.sumVideoStorageBytesByTenant(tenantId)
              : Promise.resolve(0),
            this.monthlyActiveStudentService?.getUsage(tenantId) ||
              Promise.resolve({
                used: 0,
                quotaWarningLevel: 0 as const,
                gracePeriodEndsAt: undefined as Date | undefined,
              }),
          ]);
        const videoStorageMaxBytes = entitlements.maxVideoStorageBytes;
        const videoStorageRemainingBytes =
          videoStorageMaxBytes === null
            ? null
            : Math.max(0, videoStorageMaxBytes - videoStorageUsedBytes);
        return {
          tenantId,
          name: String(tenant.name),
          slug: String(tenant.slug),
          coursesUsed,
          coursesMax: entitlements.maxCoursesPerAcademy,
          videosUsed,
          videoStorageUsedBytes,
          videoStorageMaxBytes,
          videoStorageRemainingBytes,
          videosMax: entitlements.maxHostedVideosPerAcademy,
          maxVideoSizeBytes: entitlements.maxVideoFileSizeBytes,
          activeStudentsUsed: studentUsage.used,
          activeStudentsMax:
            entitlements.maxActiveStudentsPerMonth + extraStudentPacks * 1000,
          quotaWarningLevel: studentUsage.quotaWarningLevel,
          ...(studentUsage.gracePeriodEndsAt
            ? {
                gracePeriodEndsAt: studentUsage.gracePeriodEndsAt.toISOString(),
              }
            : {}),
        };
      }),
    );

    const periodStart = subscription?.current_period_start
      ? new Date(subscription.current_period_start).toISOString()
      : undefined;
    const periodEndDate =
      subscriptionPeriodEnd ||
      (owner.entitled_plan_expires_at
        ? new Date(owner.entitled_plan_expires_at)
        : null);
    const periodEnd = periodEndDate?.toISOString();
    const subscriptionSummary: TenantSubscriptionSummary = {
      planId: entitlements.plan,
      billingCycle:
        subscription?.billing_cycle === 'annual' ? 'annual' : 'monthly',
      status:
        periodEndDate && periodEndDate.getTime() <= Date.now()
          ? 'expired'
          : subscription?.status === 'active' ||
            subscription?.status === 'cancelled' ||
            subscription?.status === 'past_due'
          ? subscription.status
          : 'active',
      extraStudentPacks,
      ...(periodStart ? { currentPeriodStart: periodStart } : {}),
      ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
      ...(subscription?.grace_period_ends_at
        ? {
            gracePeriodEndsAt: new Date(
              subscription.grace_period_ends_at,
            ).toISOString(),
          }
        : {}),
    };
    return {
      subscription: subscriptionSummary,
      plan: entitlements,
      academies,
    };
  }

  async listUserWorkspaces(
    userId: string,
    requestOrigin?: string,
  ): Promise<WorkspaceSummary[]> {
    await this.reconcileOwnerWorkspaces(userId);

    const memberships = await this.membershipService.listUserMemberships(
      userId,
    );
    if (memberships.length === 0) {
      return [];
    }

    const tenantIds = Array.from(
      new Set(memberships.map((m) => String(m.tenant_id))),
    );
    const [tenants, allDomains, currentUser] = await Promise.all([
      this.tenantRepository.findManyByIdsLean(tenantIds),
      this.tenantRepository.findDomainsByTenantsLean(tenantIds),
      this.userRepository &&
      typeof this.userRepository.findByIdLean === 'function'
        ? this.userRepository.findByIdLean(userId)
        : Promise.resolve(null),
    ]);

    const tenantMap = new Map(tenants.map((t) => [String(t._id), t]));
    const domainsByTenant = new Map<string, Array<Record<string, any>>>();
    for (const dom of allDomains) {
      const tid = String(dom.tenant_id);
      const list = domainsByTenant.get(tid) || [];
      list.push(dom);
      domainsByTenant.set(tid, list);
    }

    const baseDomain = this.getBaseDomain();
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    const clientHomepage = (
      this.configService.get<string>('CLIENT_HOMEPAGE') ||
      process.env.CLIENT_HOMEPAGE ||
      ''
    )
      .trim()
      .replace(/\/$/, '');
    const platformAppUrl = (
      this.configService.get<string>('PLATFORM_APP_URL') ||
      process.env.PLATFORM_APP_URL ||
      clientHomepage ||
      `https://app.${baseDomain}`
    )
      .trim()
      .replace(/\/$/, '');
    const normalizedOrigin = (requestOrigin || '').trim().replace(/\/$/, '');
    const isLocalRequest =
      !isProd &&
      (normalizedOrigin.includes('localhost') ||
        normalizedOrigin.includes('127.0.0.1') ||
        clientHomepage.includes('localhost') ||
        clientHomepage.includes('127.0.0.1'));
    const localBaseOrigin =
      normalizedOrigin || clientHomepage || 'http://localhost:3000';

    const summaries = await Promise.all(
      memberships.map(async (membership) => {
        const tid = String(membership.tenant_id);
        const tenant = tenantMap.get(tid);
        if (!tenant) {
          return null;
        }
        if (
          tenant.status === TenantStatus.SUSPENDED &&
          tenant.suspended_reason === 'admin'
        ) {
          return null;
        }
        const plan =
          String(tenant.owner_user_id || '') === userId && currentUser
            ? await this.getEffectiveUserPlan(currentUser)
            : await this.resolveEffectiveTenantPlan(tenant);
        const entitlements = await this.resolveCatalogPlan(plan);
        const useVercel = await this.shouldUseVercelForPlan(plan);
        const domains = domainsByTenant.get(tid) || [];
        const primary = domains.find((d) => d.is_primary) || domains[0];
        const primaryHost = primary
          ? String(primary.host)
          : `${tenant.slug}.${baseDomain}`;
        const protocol =
          primaryHost.endsWith('.local') || primaryHost.includes('localhost')
            ? 'http'
            : 'https';
        const storefrontUrl = isLocalRequest
          ? `${localBaseOrigin}/${tenant.slug}`
          : `${protocol}://${primaryHost}`;
        const studioUrl = isLocalRequest
          ? `${localBaseOrigin}/${tenant.slug}/studio`
          : `${platformAppUrl}/${tenant.slug}/studio`;
        const [coursesCount, videosCount, videoStorageBytes] =
          await Promise.all([
            typeof this.tenantRepository.countCoursesByTenant === 'function'
              ? this.tenantRepository.countCoursesByTenant(tid)
              : Promise.resolve(0),
            typeof this.tenantRepository.countVideosByTenant === 'function'
              ? this.tenantRepository.countVideosByTenant(tid)
              : Promise.resolve(0),
            typeof this.tenantRepository.sumVideoStorageBytesByTenant ===
            'function'
              ? this.tenantRepository.sumVideoStorageBytesByTenant(tid)
              : Promise.resolve(0),
          ]);

        return {
          tenantId: tid,
          name: String(tenant.name),
          slug: String(tenant.slug),
          status: (tenant.status as TenantStatus) || TenantStatus.ACTIVE,
          ...(tenant.suspended_reason
            ? {
                suspendedReason:
                  tenant.suspended_reason as TenantSuspensionReason,
              }
            : {}),
          plan,
          entitlements,
          roles: Array.isArray(membership.roles)
            ? membership.roles.map(String)
            : [],
          primaryHost,
          storefrontUrl,
          studioUrl,
          hostingTarget: useVercel ? 'vercel' : 'vps',
          usage: {
            coursesCount,
            videosCount,
            videoStorageBytes,
          },
        } satisfies WorkspaceSummary;
      }),
    );

    return summaries.filter((item): item is WorkspaceSummary => Boolean(item));
  }

  async getTenantDetails(tenantId: string) {
    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    const domains = await this.tenantRepository.findDomainsByTenantLean(
      tenantId,
    );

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

    const plan = await this.resolveEffectiveTenantPlan(tenant);
    const entitlements = await this.resolveCatalogPlan(plan);
    const vercelForTenant = await this.shouldUseVercelForPlan(plan);

    return {
      tenant,
      domains,
      plan,
      entitlements,
      baseDomain: this.getBaseDomain(),
      customDomainsEnabled: this.isCustomDomainsEnabled(),
      vercelEdgeRoutingEnabled: this.isVercelEdgeRoutingEnabled(),
      cnameTarget: this.getConfiguredCnameTarget(vercelForTenant),
      txtRecordPrefix: this.getTxtRecordPrefix(),
      providerMode: vercelForTenant
        ? ('vercel' as const)
        : this.cloudflareDomainsService?.isEnabled()
        ? ('cloudflare' as const)
        : ('standard' as const),
    };
  }

  async updateTenant(tenantId: string, input: UpdateTenantInput) {
    const tenant = await this.tenantRepository.findByIdDoc(tenantId);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    if (input.name !== undefined) tenant.name = input.name;
    if (input.accountType !== undefined)
      tenant.account_type = input.accountType;
    if (input.settings) {
      tenant.settings = {
        ...tenant.settings,
        ...input.settings,
      };
    }

    const saved = await this.tenantRepository.saveTenant(tenant);
    const domains = await this.tenantRepository.findDomainsByTenantLean(
      tenantId,
    );
    await this.invalidateTenantCaches(
      tenantId,
      tenant.slug,
      domains.map((d) => String(d.host)),
    );
    return saved;
  }

  async addCustomDomain(tenantId: string, input: AddCustomDomainInput) {
    if (!this.isCustomDomainsEnabled()) {
      throw new ForbiddenException(
        'Custom domains are disabled in this deployment configuration.',
      );
    }

    const tenant =
      typeof this.tenantRepository.findByIdLean === 'function'
        ? await this.tenantRepository.findByIdLean(tenantId)
        : null;

    if (tenant && this.isSaasPlansEnabled()) {
      const effectivePlan = await this.resolveEffectiveTenantPlan(tenant);
      const entitlements = await this.resolveCatalogPlan(effectivePlan);
      if (!entitlements.customDomains) {
        throw new ForbiddenException({
          message:
            'Custom domains are not available on your current plan. Upgrade to connect a custom domain.',
          code: 'PLAN_LIMIT_REACHED',
          limitType: 'custom_domains',
          plan: entitlements.plan,
        });
      }
    }

    const host = this.normalizeHost(input.host);
    const existing = await this.tenantRepository.findDomainByHostLean(host);
    if (existing) {
      throw new ConflictException(`Domain "${host}" is already registered`);
    }

    const tenantDomains =
      typeof this.tenantRepository.findDomainsByTenantLean === 'function'
        ? await this.tenantRepository.findDomainsByTenantLean(tenantId)
        : [];
    const activeCustomDomain = tenantDomains.find(
      (d) =>
        d.type === DomainType.CUSTOM &&
        Boolean(d.dns_verified) &&
        d.ssl_status === SslStatus.ACTIVE,
    );
    if (activeCustomDomain) {
      throw new ConflictException(
        `Only one active custom domain is allowed per academy (${activeCustomDomain.host} is already active). Remove it before adding another domain.`,
      );
    }

    const useVercel = tenant
      ? await this.shouldUseVercelForPlan(tenant.plan)
      : this.isVercelEdgeRoutingEnabled();
    const vercelSync = useVercel
      ? await this.vercelDomainsService!.addDomainToProject(host)
      : null;
    const cloudflareSync =
      !useVercel && this.cloudflareDomainsService?.isEnabled()
        ? await this.cloudflareDomainsService.addCustomHostname(host)
        : null;

    const txtPrefix = this.getTxtRecordPrefix();
    const verificationToken = `${txtPrefix}-verify=${randomBytes(12).toString(
      'hex',
    )}`;
    const cnameTarget =
      vercelSync?.cnameTarget || this.getConfiguredCnameTarget(useVercel);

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
      ...(cloudflareSync?.hostnameId
        ? {
            cname_target: cnameTarget,
            cloudflare_hostname_id: cloudflareSync.hostnameId,
          }
        : {}),
    });

    return {
      domain: created,
      providerMode: useVercel
        ? ('vercel' as const)
        : cloudflareSync
        ? ('cloudflare' as const)
        : ('standard' as const),
      dnsInstructions: {
        cnameTarget,
        txtRecordName: `_${txtPrefix}.${host}`,
        txtRecordValue: verificationToken,
        externalChallenges: vercelSync?.externalChallenges ?? [],
      },
    };
  }

  async verifyCustomDomain(tenantId: string, domainId: string) {
    if (!this.isCustomDomainsEnabled()) {
      throw new ForbiddenException(
        'Custom domains are disabled in this deployment configuration.',
      );
    }
    const domain = await this.tenantRepository.findDomainByIdAndTenant(
      tenantId,
      domainId,
    );

    if (!domain) {
      throw new NotFoundException('Domain record not found');
    }

    const tenant =
      typeof this.tenantRepository.findByIdLean === 'function'
        ? await this.tenantRepository.findByIdLean(tenantId)
        : null;

    const txtPrefix = this.resolveTxtPrefixFromToken(domain.verification_token);
    const expectedTxtHost = `_${txtPrefix}.${domain.host}`;
    let verified = false;
    try {
      const txtRecords = await dns.resolveTxt(expectedTxtHost);
      const flattened = txtRecords.map((parts) => parts.join(''));
      verified = flattened.includes(domain.verification_token || '');
    } catch {
      verified = false;
    }

    if (!verified) {
      throw new BadRequestException(
        `TXT record "${expectedTxtHost}" does not match expected verification token`,
      );
    }

    const useVercel = tenant
      ? await this.shouldUseVercelForPlan(tenant.plan)
      : Boolean(this.vercelDomainsService?.isEnabled());

    if (useVercel && this.vercelDomainsService?.isEnabled()) {
      const vercelVerify =
        await this.vercelDomainsService.verifyDomainOnProject(domain.host);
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
    if (!this.isCustomDomainsEnabled()) {
      throw new ForbiddenException(
        'Custom domains are disabled in this deployment configuration.',
      );
    }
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
    const domains = await this.tenantRepository.findDomainsByTenantLean(
      tenantId,
    );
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
    if (!this.isCustomDomainsEnabled()) {
      throw new ForbiddenException(
        'Custom domains are disabled in this deployment configuration.',
      );
    }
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

    const tenant =
      typeof this.tenantRepository.findByIdLean === 'function'
        ? await this.tenantRepository.findByIdLean(tenantId)
        : null;
    const useVercel = tenant
      ? await this.shouldUseVercelForPlan(tenant.plan)
      : Boolean(this.vercelDomainsService?.isEnabled());

    if (useVercel && this.vercelDomainsService?.isEnabled()) {
      await this.vercelDomainsService.removeDomainFromProject(domain.host);
    }
    if (domain.cloudflare_hostname_id) {
      await this.cloudflareDomainsService?.removeCustomHostname(
        domain.cloudflare_hostname_id,
      );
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
