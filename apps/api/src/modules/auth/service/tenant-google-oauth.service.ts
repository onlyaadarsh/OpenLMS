import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import {
  MembershipStatus,
  PublicTenantAuthProvidersResponse,
  TenantAuthConfigSummary,
  TenantGoogleAuthConfigInput,
  TenantRole,
  TenantStatus,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { normalizeOriginUrl } from 'src/modules/common/utils/request-origin';
import { MembershipService } from 'src/modules/membership/membership.service';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { TenantService } from 'src/modules/tenant/tenant.service';
import { UserRepository } from 'src/modules/user/repository/user.repository';
import { UserService } from 'src/modules/user/service/user.service';
import { AuthProvider } from 'src/types/auth/userEnum.types';
import { TenantAuthConfig, TenantAuthConfigDocument } from '../schema/tenant-auth-config.schema';
import { AuthService } from './auth.service';

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const STUDIO_STAFF_ROLES = new Set<string>([
  TenantRole.TENANT_OWNER,
  TenantRole.TENANT_ADMIN,
  TenantRole.INSTRUCTOR,
  TenantRole.REVIEWER,
]);

interface SignedOAuthState {
  tenantId: string;
  slug: string;
  origin: string;
  basePath: string;
  nextPath: string;
  nonce: string;
  exp: number;
}

@Injectable()
export class TenantGoogleOAuthService {
  private readonly logger = new Logger(TenantGoogleOAuthService.name);

  constructor(
    @InjectModel(TenantAuthConfig.name)
    private readonly authConfigModel: Model<TenantAuthConfigDocument>,
    private readonly tenantService: TenantService,
    private readonly userRepository: UserRepository,
    private readonly userService: UserService,
    private readonly membershipService: MembershipService,
    private readonly authService: AuthService,
    private readonly requestContext: RequestContext,
    private readonly configService: ConfigService,
    @Optional() private readonly cryptoService?: CredentialEncryptionService,
    @Optional() private readonly cacheService?: CacheService,
    @Optional() private readonly tenantRepository?: TenantRepository,
  ) {}

  private getEncryptionService(): CredentialEncryptionService {
    return (
      this.cryptoService ?? new CredentialEncryptionService(this.configService)
    );
  }

  private getSigningSecret(): string {
    return (
      this.configService.get<string>('JWT_SECRET_KEY') ||
      process.env.JWT_SECRET_KEY ||
      'default_jwt_secret_key'
    );
  }

  private sanitizeNextPath(rawNext: string | undefined, basePath: string): string {
    let candidate = (rawNext || '').trim();
    if (basePath && candidate.startsWith(basePath)) {
      candidate = candidate.slice(basePath.length) || '/';
    }
    if (
      !candidate ||
      !candidate.startsWith('/') ||
      candidate.startsWith('//') ||
      candidate.startsWith('/studio') ||
      candidate.startsWith('/login') ||
      candidate.startsWith('/register')
    ) {
      return '/';
    }
    return candidate;
  }

  private signState(payload: SignedOAuthState): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', this.getSigningSecret())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyState(rawState?: string): SignedOAuthState | null {
    if (!rawState || !rawState.includes('.')) return null;
    const parts = rawState.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = createHmac('sha256', this.getSigningSecret())
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expected);
    if (
      sigBuf.length !== expectedBuf.length ||
      !timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as SignedOAuthState;
      if (
        !parsed ||
        !parsed.tenantId ||
        !parsed.slug ||
        !parsed.origin ||
        !parsed.nonce ||
        typeof parsed.exp !== 'number' ||
        parsed.exp <= Date.now()
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private async isCustomAuthPlanAllowed(tenantId: string): Promise<{
    allowed: boolean;
    plan: string;
  }> {
    if (!this.tenantService.isSaasPlansEnabled()) {
      return { allowed: true, plan: 'open-source' };
    }
    const details = await this.tenantService.getTenantDetails(tenantId);
    const allowed = details.entitlements?.customAuthProviders !== false;
    return { allowed, plan: details.plan };
  }

  private async resolveTenantByContextOrSlug(
    tenantSlugParam?: string,
    req?: Request,
  ) {
    const ctxTenantId = this.requestContext.get('tenantId');
    if (ctxTenantId) {
      return this.tenantService.resolveById(ctxTenantId);
    }
    const ctxSlug = this.requestContext.get('tenantSlug');
    const candidateSlug = (ctxSlug || tenantSlugParam || '').trim().toLowerCase();
    if (candidateSlug) {
      return this.tenantService.resolveBySlug(candidateSlug);
    }
    if (req) {
      const rawHost =
        (req.headers['x-tenant-host'] as string | undefined) ||
        (req.headers['x-forwarded-host'] as string | undefined) ||
        req.headers.host;
      if (rawHost) {
        return this.tenantService.resolveByHost(rawHost.split(',')[0].trim());
      }
    }
    return null;
  }

  private async computeTenantOrigins(
    tenantId: string,
    slug: string,
  ): Promise<{ origins: string[]; callbackUrls: string[] }> {
    const originSet = new Set<string>();
    const clientHomepage = normalizeOriginUrl(
      this.configService.get<string>('CLIENT_PAGE') ||
        process.env.CLIENT_HOMEPAGE,
    );
    const isProd =
      (this.configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV) ===
      'production';

    if (clientHomepage) {
      originSet.add(clientHomepage);
    } else if (!isProd) {
      originSet.add('http://localhost:3000');
    }

    if (this.tenantRepository) {
      const domains = await this.tenantRepository.findDomainsByTenantLean(
        tenantId,
      );
      for (const dom of domains) {
        if (dom.type === 'custom' && dom.dns_verified !== true) continue;
        const host = String(dom.host || '').trim().toLowerCase();
        if (!host) continue;
        const proto =
          host.endsWith('.local') || host.includes('localhost')
            ? 'http'
            : 'https';
        originSet.add(`${proto}://${host}`);
      }
    }

    if (originSet.size === 0) {
      const baseDomain = (
        this.configService.get<string>('PLATFORM_BASE_DOMAIN') ||
        'openlms.local'
      ).toLowerCase();
      originSet.add(`https://${slug}.${baseDomain}`);
    }

    const origins = Array.from(originSet);
    const callbackUrls = origins.map(
      (origin) => `${origin}/api/v1/auth/tenant/google/redirect`,
    );
    return { origins, callbackUrls };
  }

  async getTenantAuthConfig(tenantId: string): Promise<TenantAuthConfigSummary> {
    const details = await this.tenantService.getTenantDetails(tenantId);
    const slug = String(details.tenant.slug);
    const [doc, urls] = await Promise.all([
      this.authConfigModel
        .findOne({ tenant_id: new Types.ObjectId(tenantId) })
        .lean(),
      this.computeTenantOrigins(tenantId, slug),
    ]);

    if (!doc) {
      return {
        google: {
          configured: false,
          enabled: false,
          clientId: '',
          hasClientSecret: false,
          allowSignUp: true,
          callbackUrls: urls.callbackUrls,
          javascriptOrigins: urls.origins,
        },
      };
    }

    let clientSecretPreview: string | undefined;
    if (doc.google_client_secret_encrypted) {
      try {
        const plain = this.getEncryptionService().decryptString(
          String(doc.google_client_secret_encrypted),
        );
        clientSecretPreview = this.getEncryptionService().maskSecretValue(plain);
      } catch {
        clientSecretPreview = '••••';
      }
    }

    return {
      google: {
        configured: Boolean(
          doc.google_client_id && doc.google_client_secret_encrypted,
        ),
        enabled: Boolean(doc.google_enabled),
        clientId: String(doc.google_client_id || ''),
        hasClientSecret: Boolean(doc.google_client_secret_encrypted),
        ...(clientSecretPreview ? { clientSecretPreview } : {}),
        allowSignUp: doc.google_allow_signup !== false,
        callbackUrls: urls.callbackUrls,
        javascriptOrigins: urls.origins,
      },
    };
  }

  async upsertTenantGoogleConfig(
    tenantId: string,
    input: TenantGoogleAuthConfigInput,
  ): Promise<TenantAuthConfigSummary> {
    const planCheck = await this.isCustomAuthPlanAllowed(tenantId);
    if (!planCheck.allowed) {
      throw new ForbiddenException({
        message:
          'Custom Google OAuth login is not included in your current plan. Upgrade to enable student Google Sign-In.',
        code: 'PLAN_LIMIT_REACHED',
        limitType: 'custom_auth_providers',
        plan: planCheck.plan,
      });
    }

    const existing = await this.authConfigModel
      .findOne({ tenant_id: new Types.ObjectId(tenantId) })
      .lean();
    const encryption = this.getEncryptionService();
    const rawSecret = input.clientSecret?.trim();
    let encryptedSecret = existing?.google_client_secret_encrypted;

    if (rawSecret && !encryption.isMaskedValue(rawSecret)) {
      encryptedSecret = encryption.encryptString(rawSecret);
    }

    if (!encryptedSecret) {
      throw new BadRequestException(
        'Google Client Secret is required when configuring Google Login',
      );
    }

    await this.authConfigModel.findOneAndUpdate(
      { tenant_id: new Types.ObjectId(tenantId) },
      {
        $set: {
          tenant_id: new Types.ObjectId(tenantId),
          google_enabled: Boolean(input.enabled),
          google_client_id: input.clientId.trim(),
          google_client_secret_encrypted: encryptedSecret,
          google_allow_signup: input.allowSignUp !== false,
        },
      },
      { upsert: true, new: true },
    );

    return this.getTenantAuthConfig(tenantId);
  }

  async deleteTenantGoogleConfig(tenantId: string): Promise<{ deleted: true }> {
    await this.authConfigModel.deleteOne({
      tenant_id: new Types.ObjectId(tenantId),
    });
    return { deleted: true };
  }

  async getPublicProviders(
    tenantSlugParam?: string,
  ): Promise<PublicTenantAuthProvidersResponse> {
    const tenant = await this.resolveTenantByContextOrSlug(tenantSlugParam);
    if (!tenant || tenant.status === TenantStatus.SUSPENDED) {
      return { google: { enabled: false, allowSignUp: false } };
    }

    const planCheck = await this.isCustomAuthPlanAllowed(tenant.tenantId);
    if (!planCheck.allowed) {
      return { google: { enabled: false, allowSignUp: false } };
    }

    const doc = await this.authConfigModel
      .findOne({ tenant_id: new Types.ObjectId(tenant.tenantId) })
      .lean();
    const ready = Boolean(
      doc?.google_enabled &&
        doc?.google_client_id &&
        doc?.google_client_secret_encrypted,
    );

    return {
      google: {
        enabled: ready,
        allowSignUp: ready ? doc!.google_allow_signup !== false : false,
      },
    };
  }

  private resolveTrustedRequestOrigin(
    req: Request,
    allowedOrigins: string[],
  ): { origin: string; isHostBased: boolean } {
    const rawHost =
      (req.headers['x-forwarded-host'] as string | undefined) ||
      (req.headers['x-tenant-host'] as string | undefined) ||
      req.headers.host ||
      '';
    const hostname = rawHost.split(',')[0].trim().toLowerCase();
    const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)
      ?.split(',')[0]
      ?.trim()
      ?.toLowerCase();
    const protocol =
      protoHeader === 'http' || protoHeader === 'https'
        ? protoHeader
        : hostname.includes('localhost') || hostname.includes('127.0.0.1')
          ? 'http'
          : 'https';

    if (hostname) {
      const candidate = `${protocol}://${hostname}`;
      if (allowedOrigins.includes(candidate)) {
        const bareHost = hostname.split(':')[0];
        const isLocalOrApp =
          bareHost === 'localhost' ||
          bareHost === '127.0.0.1' ||
          bareHost.startsWith('app.');
        return { origin: candidate, isHostBased: !isLocalOrApp };
      }
    }

    const fallback = allowedOrigins[0] || 'http://localhost:3000';
    const isLocalOrApp =
      fallback.includes('://localhost') ||
      fallback.includes('://127.0.0.1') ||
      fallback.includes('://app.');
    return { origin: fallback, isHostBased: !isLocalOrApp };
  }

  async buildStartRedirectUrl(params: {
    req: Request;
    tenantParam?: string;
    nextParam?: string;
  }): Promise<string> {
    const tenant = await this.resolveTenantByContextOrSlug(
      params.tenantParam,
      params.req,
    );
    if (!tenant || tenant.status === TenantStatus.SUSPENDED) {
      throw new BadRequestException('Academy workspace not found');
    }

    const planCheck = await this.isCustomAuthPlanAllowed(tenant.tenantId);
    if (!planCheck.allowed) {
      throw new ForbiddenException(
        'Google Sign-In is not enabled for this academy plan',
      );
    }

    const doc = await this.authConfigModel
      .findOne({ tenant_id: new Types.ObjectId(tenant.tenantId) })
      .lean();
    if (
      !doc?.google_enabled ||
      !doc.google_client_id ||
      !doc.google_client_secret_encrypted
    ) {
      throw new BadRequestException(
        'Google Sign-In is not configured for this academy',
      );
    }

    const { origins } = await this.computeTenantOrigins(
      tenant.tenantId,
      tenant.slug,
    );
    const { origin, isHostBased } = this.resolveTrustedRequestOrigin(
      params.req,
      origins,
    );
    const basePath = isHostBased ? '' : `/${tenant.slug}`;
    const nextPath = this.sanitizeNextPath(params.nextParam, basePath);
    const nonce = randomBytes(16).toString('hex');

    if (this.cacheService) {
      await this.cacheService.set(`auth:google:nonce:${nonce}`, '1', 600);
    }

    const stateToken = this.signState({
      tenantId: tenant.tenantId,
      slug: tenant.slug,
      origin,
      basePath,
      nextPath,
      nonce,
      exp: Date.now() + OAUTH_STATE_TTL_MS,
    });

    const redirectUri = `${origin}/api/v1/auth/tenant/google/redirect`;
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', String(doc.google_client_id));
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', stateToken);
    authUrl.searchParams.set('prompt', 'select_account');

    return authUrl.toString();
  }

  private buildFailureRedirect(
    state: SignedOAuthState | null,
    reason:
      | 'oauth_failed'
      | 'oauth_cancelled'
      | 'signup_disabled'
      | 'admin_password_required'
      | 'unauthorized',
  ): { redirectUrl: string } {
    if (!state) {
      const fallbackOrigin =
        normalizeOriginUrl(
          this.configService.get<string>('CLIENT_PAGE') ||
            process.env.CLIENT_HOMEPAGE,
        ) || 'http://localhost:3000';
      return {
        redirectUrl: `${fallbackOrigin}/login?reason=${reason}`,
      };
    }
    return {
      redirectUrl: `${state.origin}${state.basePath}/login?reason=${reason}`,
    };
  }

  async handleCallback(params: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<{ accessToken?: string; redirectUrl: string }> {
    const parsedState = this.verifyState(params.state);
    if (!parsedState) {
      return this.buildFailureRedirect(null, 'oauth_failed');
    }

    if (this.cacheService) {
      const nonceKey = `auth:google:nonce:${parsedState.nonce}`;
      const existingNonce = await this.cacheService.get<string>(nonceKey);
      if (!existingNonce) {
        return this.buildFailureRedirect(parsedState, 'oauth_failed');
      }
      await this.cacheService.del(nonceKey).catch(() => undefined);
    }

    if (params.error || !params.code) {
      return this.buildFailureRedirect(parsedState, 'oauth_cancelled');
    }

    const [tenant, doc] = await Promise.all([
      this.tenantService.resolveById(parsedState.tenantId),
      this.authConfigModel
        .findOne({ tenant_id: new Types.ObjectId(parsedState.tenantId) })
        .lean(),
    ]);
    if (
      !tenant ||
      tenant.status === TenantStatus.SUSPENDED ||
      !doc?.google_enabled ||
      !doc.google_client_id ||
      !doc.google_client_secret_encrypted
    ) {
      return this.buildFailureRedirect(parsedState, 'oauth_failed');
    }

    let clientSecret: string;
    try {
      clientSecret = this.getEncryptionService().decryptString(
        String(doc.google_client_secret_encrypted),
      );
    } catch {
      return this.buildFailureRedirect(parsedState, 'oauth_failed');
    }

    const redirectUri = `${parsedState.origin}/api/v1/auth/tenant/google/redirect`;
    let googleAccessToken = '';
    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: params.code,
          client_id: String(doc.google_client_id),
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      const tokenPayload = (await tokenRes.json().catch(() => null)) as {
        access_token?: string;
      } | null;
      if (!tokenRes.ok || !tokenPayload?.access_token) {
        return this.buildFailureRedirect(parsedState, 'oauth_failed');
      }
      googleAccessToken = tokenPayload.access_token;
    } catch (err) {
      this.logger.warn(
        `Google token exchange failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      return this.buildFailureRedirect(parsedState, 'oauth_failed');
    }

    let profile: {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      given_name?: string;
      family_name?: string;
      name?: string;
      picture?: string;
    } | null = null;
    try {
      const userRes = await fetch(
        'https://openidconnect.googleapis.com/v1/userinfo',
        {
          headers: { Authorization: `Bearer ${googleAccessToken}` },
        },
      );
      if (!userRes.ok) {
        return this.buildFailureRedirect(parsedState, 'oauth_failed');
      }
      profile = (await userRes.json().catch(() => null)) as typeof profile;
    } catch {
      return this.buildFailureRedirect(parsedState, 'oauth_failed');
    }

    const normalizedEmail = (profile?.email || '').trim().toLowerCase();
    if (!normalizedEmail || profile?.email_verified !== true) {
      return this.buildFailureRedirect(parsedState, 'oauth_failed');
    }

    const existingUser = await this.userRepository.findByEmailLean(normalizedEmail);
    let userRecord: Record<string, any> | null = existingUser;
    let resolvedRoles: TenantRole[] = [TenantRole.LEARNER];

    if (existingUser) {
      if (existingUser.status !== 'ACTIVE' || existingUser.is_deleted) {
        return this.buildFailureRedirect(parsedState, 'unauthorized');
      }
      if (existingUser.is_super_admin) {
        return this.buildFailureRedirect(parsedState, 'admin_password_required');
      }

      const existingMembership = await this.membershipService.getMembership(
        tenant.tenantId,
        String(existingUser._id),
      );
      if (existingMembership) {
        if (existingMembership.status !== MembershipStatus.ACTIVE) {
          return this.buildFailureRedirect(parsedState, 'unauthorized');
        }
        const memberRoles = Array.isArray(existingMembership.roles)
          ? existingMembership.roles.map(String)
          : [];
        if (memberRoles.some((role) => STUDIO_STAFF_ROLES.has(role))) {
          return this.buildFailureRedirect(
            parsedState,
            'admin_password_required',
          );
        }
        resolvedRoles =
          existingMembership.roles.length > 0
            ? existingMembership.roles
            : [TenantRole.LEARNER];
      } else {
        if (
          tenant.settings?.allowSelfSignup === false ||
          doc.google_allow_signup === false
        ) {
          return this.buildFailureRedirect(parsedState, 'signup_disabled');
        }
        const membership = await this.membershipService.ensureMembership({
          tenantId: tenant.tenantId,
          userId: String(existingUser._id),
          roles: [TenantRole.LEARNER],
        });
        resolvedRoles = membership.roles;
      }
    } else {
      if (
        tenant.settings?.allowSelfSignup === false ||
        doc.google_allow_signup === false
      ) {
        return this.buildFailureRedirect(parsedState, 'signup_disabled');
      }

      const rawFirst = (profile?.given_name || profile?.name || 'Learner').trim();
      const firstName = rawFirst.length >= 2 ? rawFirst.slice(0, 60) : 'Learner';
      const rawLast = (profile?.family_name || 'Student').trim();
      const lastName = rawLast.length >= 1 ? rawLast.slice(0, 60) : 'Student';

      const created = await this.userRepository.createUser({
        provider: AuthProvider.GOOGLE,
        user_id: `google-${profile?.sub || randomBytes(8).toString('hex')}`,
        status: 'ACTIVE',
        is_deleted: false,
        first_name: firstName,
        last_name: lastName,
        is_email_verified: true,
        email: normalizedEmail,
        profile_picture_url: profile?.picture || undefined,
      });

      const membership = await this.membershipService.ensureMembership({
        tenantId: tenant.tenantId,
        userId: String(created._id),
        roles: [TenantRole.LEARNER],
      });
      resolvedRoles = membership.roles;
      userRecord = created as unknown as Record<string, any>;
    }

    const tokenPayload = {
      id: userRecord!._id,
      email: userRecord!.email,
      sub: userRecord!.user_id,
      tid: tenant.tenantId,
      roles: resolvedRoles,
      isSuperAdmin: false,
    };
    const accessToken = await this.authService.signedPayload(tokenPayload);
    await this.userService.storeToken(String(userRecord!.user_id), accessToken);
    await this.authService.recordLearnerLogin(
      tenant.tenantId,
      String(userRecord!._id),
      resolvedRoles,
    );

    const safeDest = this.sanitizeNextPath(
      parsedState.nextPath,
      parsedState.basePath,
    );
    return {
      accessToken,
      redirectUrl: `${parsedState.origin}${parsedState.basePath}${safeDest}`,
    };
  }
}
