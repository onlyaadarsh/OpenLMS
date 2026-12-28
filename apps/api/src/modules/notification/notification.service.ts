import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import * as nodemailer from 'nodemailer';
import sharp from 'sharp';
import {
  EmailTemplateType,
  PreviewEmailInput,
  PublicContactInquiryInput,
  TenantSmtpConfigInput,
  TenantSmtpConfigSummary,
} from '@openlms/types';
import { createDefaultThemeConfig } from '@openlms/theme';
import { normalizeOriginUrl } from 'src/modules/common/utils/request-origin';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { assertSafeSmtpHost } from 'src/modules/payment/security/ssrf-guard';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { TenantService } from 'src/modules/tenant/tenant.service';
import { ThemeService } from 'src/modules/theme/theme.service';
import { NotificationRepository } from './repository/notification.repository';
import { EmailDeliveryStatus } from './schemas/email-log.schema';
import { buildBrandedTransactionalEmail } from './templates/transactional-email.builder';

const BRAND_LOGO_CID = 'openlms-brand-logo';
const SMTP_TIMEOUT_MS = 10_000;

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private transporter: nodemailer.Transporter | null = null;
  private readonly tenantTransporters = new Map<
    string,
    { signature: string; transporter: nodemailer.Transporter }
  >();

  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly themeService: ThemeService,
    @Optional() private readonly configService?: ConfigService,
    @Optional()
    @Inject(StorageAdapter)
    private readonly storageAdapter?: StorageAdapter,
    @Optional()
    private readonly cryptoService?: CredentialEncryptionService,
    @Optional()
    private readonly tenantRepository?: TenantRepository,
    @Optional()
    @Inject(forwardRef(() => TenantService))
    private readonly tenantService?: TenantService,
  ) {
    const smtpHost =
      this.configService?.get<string>('SMTP_HOST') ?? process.env.SMTP_HOST;
    if (smtpHost) {
      const port = Number(
        this.configService?.get<string>('SMTP_PORT') ??
          process.env.SMTP_PORT ??
          587,
      );
      const user =
        this.configService?.get<string>('SMTP_USER') ?? process.env.SMTP_USER;
      const pass =
        this.configService?.get<string>('SMTP_PASS') ?? process.env.SMTP_PASS;

      this.transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: port === 465,
        auth: user && pass ? { user, pass } : undefined,
      });
    }
  }

  private defaultSiteOrigin(): string {
    return (
      normalizeOriginUrl(
        this.configService?.get<string>('CLIENT_PAGE') ||
          process.env.CLIENT_HOMEPAGE,
      ) || 'http://localhost:3000'
    );
  }

  private getEncryptionService(): CredentialEncryptionService {
    return (
      this.cryptoService ?? new CredentialEncryptionService(this.configService)
    );
  }

  private sanitizeDisplayName(name: string): string {
    return String(name || 'Academy')
      .replace(/[\r\n"<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private evictTenantTransporter(tenantId: string): void {
    const existing = this.tenantTransporters.get(tenantId);
    if (existing) {
      if (typeof (existing.transporter as any).close === 'function') {
        try {
          (existing.transporter as any).close();
        } catch {
          // ignore close errors
        }
      }
      this.tenantTransporters.delete(tenantId);
    }
  }

  private createTenantTransporter(params: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
  }): nodemailer.Transporter {
    assertSafeSmtpHost(params.host);
    return nodemailer.createTransport({
      host: params.host,
      port: params.port,
      secure: params.secure,
      auth: {
        user: params.user,
        pass: params.pass,
      },
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS + 5000,
    });
  }

  private async resolveSiteOriginForTenant(
    tenantId: string,
    explicitOrigin?: string,
  ): Promise<string> {
    const normalizedExplicit = normalizeOriginUrl(explicitOrigin);
    if (normalizedExplicit) {
      return normalizedExplicit;
    }

    const fallback = this.defaultSiteOrigin();
    if (!this.tenantRepository) {
      return fallback;
    }

    try {
      const [tenant, domains] = await Promise.all([
        this.tenantRepository.findByIdLean(tenantId),
        this.tenantRepository.findDomainsByTenantLean(tenantId),
      ]);
      if (!tenant) {
        return fallback;
      }

      const isProd =
        (this.configService?.get<string>('NODE_ENV') ??
          process.env.NODE_ENV) === 'production';
      if (!isProd && (fallback.includes('localhost') || fallback.includes('127.0.0.1'))) {
        return `${fallback.replace(/\/$/, '')}/${tenant.slug}`;
      }

      const verifiedPrimary =
        domains.find((d) => d.is_primary && d.dns_verified !== false) ||
        domains.find((d) => d.type === 'subdomain') ||
        domains[0];
      if (verifiedPrimary?.host) {
        const host = String(verifiedPrimary.host);
        const protocol =
          host.endsWith('.local') || host.includes('localhost')
            ? 'http'
            : 'https';
        return `${protocol}://${host}`;
      }
    } catch {
      // ignore fallback resolution failures
    }

    return fallback;
  }

  async getSmtpConfig(tenantId: string): Promise<TenantSmtpConfigSummary> {
    const [doc, compiled] = await Promise.all([
      typeof this.notificationRepository.findSmtpConfigByTenant === 'function'
        ? this.notificationRepository.findSmtpConfigByTenant(tenantId)
        : Promise.resolve(null),
      this.themeService.getPublishedTheme(tenantId).catch(() => null),
    ]);

    const fallbackName =
      compiled?.theme?.branding?.brandName || 'Learning Academy';
    const fallbackReplyTo = compiled?.theme?.emailTheme?.replyToEmail;

    if (!doc) {
      return {
        configured: false,
        enabled: false,
        smtpHost: '',
        smtpPort: 587,
        smtpSecure: false,
        smtpUsername: '',
        hasPassword: false,
        fromName: fallbackName,
        fromEmail: '',
        ...(fallbackReplyTo ? { replyToEmail: fallbackReplyTo } : {}),
        platformFallbackActive: Boolean(this.transporter),
      };
    }

    let passwordPreview: string | undefined;
    if (doc.smtp_password_encrypted) {
      try {
        const decrypted = this.getEncryptionService().decryptString(
          String(doc.smtp_password_encrypted),
        );
        passwordPreview =
          this.getEncryptionService().maskSecretValue(decrypted);
      } catch {
        passwordPreview = '••••';
      }
    }

    return {
      configured: true,
      enabled: Boolean(doc.enabled),
      smtpHost: String(doc.smtp_host || ''),
      smtpPort: Number(doc.smtp_port || 587),
      smtpSecure: Boolean(doc.smtp_secure),
      smtpUsername: String(doc.smtp_username || ''),
      hasPassword: Boolean(doc.smtp_password_encrypted),
      ...(passwordPreview ? { passwordPreview } : {}),
      fromName: String(doc.from_name || fallbackName),
      fromEmail: String(doc.from_email || ''),
      ...(doc.reply_to_email
        ? { replyToEmail: String(doc.reply_to_email) }
        : {}),
      ...(doc.last_verified_at
        ? { lastVerifiedAt: new Date(doc.last_verified_at).toISOString() }
        : {}),
      ...(doc.last_test_status
        ? {
            lastTestStatus: doc.last_test_status as 'verified' | 'failed',
          }
        : {}),
      ...(doc.last_test_error
        ? { lastTestError: String(doc.last_test_error) }
        : {}),
      platformFallbackActive: !doc.enabled && Boolean(this.transporter),
    };
  }

  private async isWhiteLabelSmtpAllowed(tenantId: string): Promise<{
    allowed: boolean;
    plan?: string;
  }> {
    if (!this.tenantService?.isSaasPlansEnabled()) {
      return { allowed: true };
    }
    const details = await this.tenantService.getTenantDetails(tenantId);
    return {
      allowed: details?.entitlements?.whiteLabelSmtp !== false,
      plan: details?.plan,
    };
  }

  private async assertWhiteLabelSmtpAllowed(tenantId: string): Promise<void> {
    const check = await this.isWhiteLabelSmtpAllowed(tenantId);
    if (!check.allowed) {
      throw new ForbiddenException({
        message:
          'White-label SMTP is available on Starter, Pro, and Scale plans. Upgrade your plan to send emails from your own domain.',
        code: 'PLAN_LIMIT_REACHED',
        limitType: 'white_label_smtp',
        plan: check.plan,
      });
    }
  }

  async upsertSmtpConfig(
    tenantId: string,
    input: TenantSmtpConfigInput,
  ): Promise<TenantSmtpConfigSummary> {
    await this.assertWhiteLabelSmtpAllowed(tenantId);
    const safeHost = assertSafeSmtpHost(input.smtpHost);
    const existing =
      typeof this.notificationRepository.findSmtpConfigByTenant === 'function'
        ? await this.notificationRepository.findSmtpConfigByTenant(tenantId)
        : null;

    const encryption = this.getEncryptionService();
    const rawPassword = input.smtpPassword?.trim();
    let encryptedPassword = existing?.smtp_password_encrypted as
      | string
      | undefined;

    if (rawPassword && !encryption.isMaskedValue(rawPassword)) {
      encryptedPassword = encryption.encryptString(rawPassword);
    }

    if (!encryptedPassword) {
      throw new BadRequestException(
        'SMTP password or API key is required when configuring custom SMTP',
      );
    }

    await this.notificationRepository.upsertSmtpConfig(tenantId, {
      enabled: Boolean(input.enabled),
      smtp_host: safeHost,
      smtp_port: Number(input.smtpPort || 587),
      smtp_secure: Boolean(input.smtpSecure),
      smtp_username: input.smtpUsername.trim(),
      smtp_password_encrypted: encryptedPassword,
      from_name: this.sanitizeDisplayName(input.fromName),
      from_email: input.fromEmail.trim().toLowerCase(),
      reply_to_email: input.replyToEmail?.trim()
        ? input.replyToEmail.trim().toLowerCase()
        : undefined,
    });

    this.evictTenantTransporter(tenantId);
    return this.getSmtpConfig(tenantId);
  }

  async deleteSmtpConfig(tenantId: string): Promise<{ deleted: true }> {
    await this.notificationRepository.deleteSmtpConfig(tenantId);
    this.evictTenantTransporter(tenantId);
    return { deleted: true };
  }

  private async resolveTenantMailTransport(tenantId: string): Promise<{
    transporter: nodemailer.Transporter;
    fromEmail: string;
    fromName?: string;
    replyToEmail?: string;
  } | null> {
    if (typeof this.notificationRepository.findSmtpConfigByTenant !== 'function') {
      return null;
    }
    const planCheck = await this.isWhiteLabelSmtpAllowed(tenantId);
    if (!planCheck.allowed) {
      return null;
    }

    const doc = await this.notificationRepository.findSmtpConfigByTenant(tenantId);
    if (
      !doc ||
      !doc.enabled ||
      !doc.smtp_host ||
      !doc.smtp_username ||
      !doc.smtp_password_encrypted ||
      !doc.from_email
    ) {
      return null;
    }

    const host = assertSafeSmtpHost(String(doc.smtp_host));
    const port = Number(doc.smtp_port || 587);
    const secure = Boolean(doc.smtp_secure);
    const user = String(doc.smtp_username);
    const encryptedPass = String(doc.smtp_password_encrypted);
    const signature = `${host}:${port}:${secure}:${user}:${encryptedPass}`;

    const cached = this.tenantTransporters.get(tenantId);
    if (cached && cached.signature === signature) {
      return {
        transporter: cached.transporter,
        fromEmail: String(doc.from_email),
        fromName: doc.from_name ? String(doc.from_name) : undefined,
        replyToEmail: doc.reply_to_email
          ? String(doc.reply_to_email)
          : undefined,
      };
    }

    const decryptedPass = this.getEncryptionService().decryptString(encryptedPass);
    const transporter = this.createTenantTransporter({
      host,
      port,
      secure,
      user,
      pass: decryptedPass,
    });
    this.evictTenantTransporter(tenantId);
    this.tenantTransporters.set(tenantId, { signature, transporter });

    return {
      transporter,
      fromEmail: String(doc.from_email),
      fromName: doc.from_name ? String(doc.from_name) : undefined,
      replyToEmail: doc.reply_to_email ? String(doc.reply_to_email) : undefined,
    };
  }

  async verifySmtpConfig(
    tenantId: string,
    toEmail?: string,
    siteOrigin?: string,
  ): Promise<{
    verified: boolean;
    message: string;
    testEmailSent?: boolean;
  }> {
    await this.assertWhiteLabelSmtpAllowed(tenantId);
    const doc =
      typeof this.notificationRepository.findSmtpConfigByTenant === 'function'
        ? await this.notificationRepository.findSmtpConfigByTenant(tenantId)
        : null;
    if (!doc || !doc.smtp_host || !doc.smtp_password_encrypted) {
      throw new BadRequestException(
        'Save custom SMTP settings before running verification',
      );
    }

    const host = assertSafeSmtpHost(String(doc.smtp_host));
    const port = Number(doc.smtp_port || 587);
    const secure = Boolean(doc.smtp_secure);
    const user = String(doc.smtp_username);
    const pass = this.getEncryptionService().decryptString(
      String(doc.smtp_password_encrypted),
    );
    const transporter = this.createTenantTransporter({
      host,
      port,
      secure,
      user,
      pass,
    });

    try {
      await transporter.verify();
      await this.notificationRepository.updateSmtpVerification(
        tenantId,
        'verified',
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'SMTP handshake verification failed';
      await this.notificationRepository.updateSmtpVerification(
        tenantId,
        'failed',
        msg,
      );
      if (typeof (transporter as any).close === 'function') {
        try {
          (transporter as any).close();
        } catch {
          // ignore
        }
      }
      throw new BadRequestException(`SMTP verification failed: ${msg}`);
    }

    let testEmailSent = false;
    if (toEmail?.trim()) {
      const compiled = await this.themeService.getPublishedTheme(tenantId);
      const resolvedOrigin = await this.resolveSiteOriginForTenant(
        tenantId,
        siteOrigin,
      );
      const rendered = buildBrandedTransactionalEmail({
        type: EmailTemplateType.WELCOME,
        theme: compiled.theme,
        copy: compiled.copy,
        recipientName: 'Academy Admin',
        siteOrigin: resolvedOrigin,
      });

      const fromDisplay = this.sanitizeDisplayName(
        String(doc.from_name || compiled.theme.branding.brandName),
      );
      await transporter.sendMail({
        from: `${fromDisplay} <${String(doc.from_email)}>`,
        to: toEmail.trim(),
        replyTo:
          (doc.reply_to_email ? String(doc.reply_to_email) : undefined) ||
          compiled.theme.emailTheme?.replyToEmail ||
          String(doc.from_email),
        subject: `[${fromDisplay}] White-Label SMTP Test`,
        text: rendered.text,
        html: rendered.html,
      });
      testEmailSent = true;
    }

    if (typeof (transporter as any).close === 'function') {
      try {
        (transporter as any).close();
      } catch {
        // ignore
      }
    }

    return {
      verified: true,
      message: testEmailSent
        ? `SMTP verified and white-label test email sent to ${toEmail!.trim()}.`
        : 'SMTP connection and credentials verified.',
      testEmailSent,
    };
  }

  private sanitizePreviewHtml(type: EmailTemplateType, html: string): string {
    if (type !== EmailTemplateType.PASSWORD_RESET) {
      return html;
    }
    return html.replace(/([?&]token=)[^"'\s&<]+/gi, '$1[REDACTED]');
  }

  async renderPreview(
    tenantId: string,
    input: PreviewEmailInput,
    siteOrigin?: string,
  ) {
    const [compiled, resolvedOrigin] = await Promise.all([
      this.themeService.getPublishedTheme(tenantId),
      this.resolveSiteOriginForTenant(tenantId, siteOrigin),
    ]);
    return buildBrandedTransactionalEmail({
      type: input.type,
      theme: compiled.theme,
      copy: compiled.copy,
      recipientName: input.recipientName,
      courseTitle: input.courseTitle,
      amountLabel: input.amountLabel,
      credentialId: input.credentialId,
      siteOrigin: resolvedOrigin,
    });
  }

  private extractBrandStorageKey(logoUrl?: string): string | null {
    if (!logoUrl) return null;
    try {
      const parsed = new URL(logoUrl, 'http://localhost');
      if (
        !parsed.pathname.endsWith('/storage/public') &&
        !parsed.pathname.endsWith('/storage/local/file')
      ) {
        return null;
      }
      const key = (parsed.searchParams.get('key') || '').trim().replace(/^\/+/, '');
      if (!/^tenants\/[a-zA-Z0-9_-]+\/(brand|avatars)\/[^/]+$/.test(key)) {
        return null;
      }
      return key;
    } catch {
      return null;
    }
  }

  private async resolveInlineBrandAttachment(logoUrl?: string): Promise<{
    filename: string;
    content: Buffer;
    contentType: string;
    cid: string;
    contentDisposition: 'inline';
  } | null> {
    if (!this.storageAdapter?.getObjectBuffer) return null;
    const key = this.extractBrandStorageKey(logoUrl);
    if (!key) return null;

    try {
      const raw = await this.storageAdapter.getObjectBuffer(key);
      if (!raw || raw.length === 0) return null;

      const header = raw.subarray(0, 12).toString('ascii');
      if (header.startsWith('RIFF') && header.includes('WEBP')) {
        try {
          const png = await sharp(raw).png().toBuffer();
          return {
            filename: 'brand-logo.png',
            content: png,
            contentType: 'image/png',
            cid: BRAND_LOGO_CID,
            contentDisposition: 'inline',
          };
        } catch {
          return {
            filename: 'brand-logo.webp',
            content: raw,
            contentType: 'image/webp',
            cid: BRAND_LOGO_CID,
            contentDisposition: 'inline',
          };
        }
      }

      if (raw[0] === 0xff && raw[1] === 0xd8) {
        return {
          filename: 'brand-logo.jpg',
          content: raw,
          contentType: 'image/jpeg',
          cid: BRAND_LOGO_CID,
          contentDisposition: 'inline',
        };
      }

      return {
        filename: 'brand-logo.png',
        content: raw,
        contentType: 'image/png',
        cid: BRAND_LOGO_CID,
        contentDisposition: 'inline',
      };
    } catch (err) {
      this.logger.warn(
        `Could not inline brand logo (${key}) for email: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }

  async sendBrandedEmail(
    tenantId: string,
    toEmail: string,
    input: PreviewEmailInput & {
      courseSlug?: string;
      siteOrigin?: string;
      resetUrl?: string;
    },
  ) {
    const [compiled, resolvedOrigin, tenantTransport] = await Promise.all([
      this.themeService.getPublishedTheme(tenantId),
      this.resolveSiteOriginForTenant(tenantId, input.siteOrigin),
      this.resolveTenantMailTransport(tenantId),
    ]);
    const buildEmail = (logoSrcOverride?: string) =>
      buildBrandedTransactionalEmail({
        type: input.type,
        theme: compiled.theme,
        copy: compiled.copy,
        recipientName: input.recipientName,
        courseTitle: input.courseTitle,
        courseSlug: input.courseSlug,
        amountLabel: input.amountLabel,
        credentialId: input.credentialId,
        resetUrl: input.resetUrl,
        siteOrigin: resolvedOrigin,
        logoSrcOverride,
      });
    const rendered = buildEmail();

    const platformFromAddress =
      this.configService?.get<string>('SMTP_FROM') ??
      process.env.SMTP_FROM ??
      'noreply@openlms.local';
    const previewHtml = this.sanitizePreviewHtml(input.type, rendered.html);

    const activeTransporter = tenantTransport?.transporter || this.transporter;
    const fromEmail = tenantTransport?.fromEmail || platformFromAddress;
    const fromDisplayName = this.sanitizeDisplayName(
      tenantTransport?.fromName || compiled.theme.branding.brandName,
    );
    const replyTo =
      tenantTransport?.replyToEmail ||
      compiled.theme.emailTheme?.replyToEmail ||
      (tenantTransport ? tenantTransport.fromEmail : undefined);
    const transportMode = tenantTransport
      ? 'tenant_smtp'
      : activeTransporter
        ? 'platform_smtp'
        : 'simulated';

    if (!activeTransporter) {
      this.logger.log(
        `SMTP not configured — recorded simulated "${input.type}" email to ${toEmail}`,
      );
      return this.notificationRepository.createLog({
        tenant_id: new Types.ObjectId(tenantId),
        recipient_email: toEmail,
        template_type: input.type,
        subject: rendered.subject,
        status: EmailDeliveryStatus.SIMULATED,
        preview_html: previewHtml,
        metadata: {
          credentialId: input.credentialId,
          transport: transportMode,
        },
      });
    }

    try {
      const inlineLogo = await this.resolveInlineBrandAttachment(
        compiled.theme.branding.logoLightUrl,
      );
      const outgoing = inlineLogo
        ? buildEmail(`cid:${BRAND_LOGO_CID}`)
        : rendered;

      const info = await activeTransporter.sendMail({
        from: `${fromDisplayName} <${fromEmail}>`,
        to: toEmail,
        ...(replyTo ? { replyTo } : {}),
        subject: outgoing.subject,
        text: outgoing.text,
        html: outgoing.html,
        ...(inlineLogo ? { attachments: [inlineLogo] } : {}),
      });

      return this.notificationRepository.createLog({
        tenant_id: new Types.ObjectId(tenantId),
        recipient_email: toEmail,
        template_type: input.type,
        subject: rendered.subject,
        status: EmailDeliveryStatus.SENT,
        message_id: info.messageId,
        preview_html: previewHtml,
        metadata: {
          credentialId: input.credentialId,
          transport: transportMode,
          fromEmail,
        },
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'SMTP delivery failed';
      this.logger.warn(`Failed sending email to ${toEmail}: ${message}`);
      return this.notificationRepository.createLog({
        tenant_id: new Types.ObjectId(tenantId),
        recipient_email: toEmail,
        template_type: input.type,
        subject: rendered.subject,
        status: EmailDeliveryStatus.FAILED,
        error_message: message,
        preview_html: previewHtml,
        metadata: {
          credentialId: input.credentialId,
          transport: transportMode,
          fromEmail,
        },
      });
    }
  }

  async sendWelcomeEmail(
    tenantId: string,
    email: string,
    recipientName: string,
    siteOrigin?: string,
  ) {
    return this.sendBrandedEmail(tenantId, email, {
      type: EmailTemplateType.WELCOME,
      recipientName,
      courseTitle: '',
      amountLabel: '',
      credentialId: '',
      siteOrigin,
    });
  }

  async sendPlanQuotaWarningEmail(
    tenantId: string,
    email: string,
    warningLevel: 80 | 100,
    used: number,
    limit: number,
  ) {
    return this.sendBrandedEmail(tenantId, email, {
      type: EmailTemplateType.ACTIVE_STUDENT_QUOTA_WARNING,
      recipientName: 'Academy admin',
      courseTitle: '',
      amountLabel: `${warningLevel}%: ${used.toLocaleString('en-IN')} of ${limit.toLocaleString('en-IN')} active students`,
      credentialId: '',
    });
  }

  async sendEnrollmentReceiptEmail(
    tenantId: string,
    email: string,
    recipientName: string,
    courseTitle: string,
    courseSlug: string,
    amountLabel: string,
    siteOrigin?: string,
  ) {
    return this.sendBrandedEmail(tenantId, email, {
      type: EmailTemplateType.ENROLLMENT_RECEIPT,
      recipientName,
      courseTitle,
      courseSlug,
      amountLabel,
      credentialId: '',
      siteOrigin,
    });
  }

  async sendCertificateEarnedEmail(
    tenantId: string,
    email: string,
    recipientName: string,
    courseTitle: string,
    credentialId: string,
    siteOrigin?: string,
  ) {
    return this.sendBrandedEmail(tenantId, email, {
      type: EmailTemplateType.CERTIFICATE_EARNED,
      recipientName,
      courseTitle,
      amountLabel: '',
      credentialId,
      siteOrigin,
    });
  }

  async sendPasswordResetEmail(
    tenantId: string | undefined,
    email: string,
    recipientName: string,
    resetUrl: string,
    siteOrigin?: string,
  ) {
    if (tenantId) {
      return this.sendBrandedEmail(tenantId, email, {
        type: EmailTemplateType.PASSWORD_RESET,
        recipientName,
        courseTitle: '',
        amountLabel: '',
        credentialId: '',
        resetUrl,
        siteOrigin,
      });
    }

    const theme = createDefaultThemeConfig('OpenLMS');
    const rendered = buildBrandedTransactionalEmail({
      type: EmailTemplateType.PASSWORD_RESET,
      theme,
      copy: {},
      recipientName,
      resetUrl,
      siteOrigin: siteOrigin || this.defaultSiteOrigin(),
    });

    if (!this.transporter) {
      this.logger.log(
        `SMTP_HOST not set — simulated password reset email for ${email}`,
      );
      return { status: EmailDeliveryStatus.SIMULATED };
    }

    const fromAddress =
      this.configService?.get<string>('SMTP_FROM') ??
      process.env.SMTP_FROM ??
      'noreply@openlms.local';

    try {
      await this.transporter.sendMail({
        from: `${theme.branding.brandName} <${fromAddress}>`,
        to: email,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });
      return { status: EmailDeliveryStatus.SENT };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'SMTP delivery failed';
      this.logger.warn(`Failed sending password reset email to ${email}: ${message}`);
      return { status: EmailDeliveryStatus.FAILED, error_message: message };
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async sendPublicContactInquiry(input: PublicContactInquiryInput) {
    const recipients =
      this.configService?.get<string[]>('contact.inboxEmails') ?? [];

    if (recipients.length === 0) {
      this.logger.warn(
        `CONTACT_INBOX_EMAIL is not configured — cannot route inquiry from ${input.email}`,
      );
      return {
        status: EmailDeliveryStatus.FAILED,
        error_message: 'Contact inbox email is not configured.',
      };
    }

    const safeTopic = input.topic?.trim() || 'General Enquiry';
    const subject = `[ClassRoot Contact] ${safeTopic} — ${input.name}`;
    const text = [
      `New contact inquiry from ClassRoot`,
      ``,
      `Name: ${input.name}`,
      `Email: ${input.email}`,
      input.phone ? `Phone / WhatsApp: ${input.phone}` : null,
      `Topic: ${safeTopic}`,
      ``,
      `Message:`,
      input.message,
    ]
      .filter((line) => line !== null)
      .join('\n');

    const html = `
      <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fafafa;color:#09090b;">
        <div style="background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;padding:24px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#059669;">ClassRoot Contact Inquiry</p>
          <h2 style="margin:0 0 20px;font-size:20px;color:#09090b;">${this.escapeHtml(safeTopic)}</h2>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr><td style="padding:6px 0;color:#71717b;width:140px;">Name</td><td style="padding:6px 0;font-weight:600;color:#09090b;">${this.escapeHtml(input.name)}</td></tr>
            <tr><td style="padding:6px 0;color:#71717b;">Email</td><td style="padding:6px 0;"><a href="mailto:${this.escapeHtml(input.email)}" style="color:#059669;">${this.escapeHtml(input.email)}</a></td></tr>
            ${input.phone ? `<tr><td style="padding:6px 0;color:#71717b;">Phone / WhatsApp</td><td style="padding:6px 0;color:#09090b;">${this.escapeHtml(input.phone)}</td></tr>` : ''}
          </table>
          <div style="margin-top:20px;padding:16px;background:#f4f4f5;border-radius:12px;font-size:14px;line-height:1.6;color:#18181b;white-space:pre-wrap;">${this.escapeHtml(input.message)}</div>
        </div>
      </div>
    `;

    if (!this.transporter) {
      this.logger.log(
        `SMTP_HOST not set — simulated contact inquiry from ${input.email} to ${recipients.join(', ')}`,
      );
      return { status: EmailDeliveryStatus.SIMULATED };
    }

    const fromAddress =
      this.configService?.get<string>('SMTP_FROM') ??
      process.env.SMTP_FROM ??
      'noreply@openlms.local';

    try {
      await this.transporter.sendMail({
        from: `ClassRoot <${fromAddress}>`,
        to: recipients,
        replyTo: input.email,
        subject,
        text,
        html,
      });
      return { status: EmailDeliveryStatus.SENT };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'SMTP delivery failed';
      this.logger.warn(
        `Failed sending contact inquiry from ${input.email}: ${message}`,
      );
      return { status: EmailDeliveryStatus.FAILED, error_message: message };
    }
  }

  async listLogs(
    tenantId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    return this.notificationRepository.listLogsByTenant(tenantId, params);
  }
}
