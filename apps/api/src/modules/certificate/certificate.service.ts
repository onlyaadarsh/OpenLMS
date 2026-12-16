import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import {
  AuthenticatedActor,
  CertificateDetail,
  CertificateTemplateConfig,
  EnrollmentStatus,
  Permission,
  PublicCertificateVerification,
  WebhookEventType,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import { normalizeOriginUrl } from 'src/modules/common/utils/request-origin';
import { CourseRepository } from 'src/modules/course/repository/course.repository';
import { EnrollmentRepository } from 'src/modules/enrollment/repository/enrollment.repository';
import { WebhookDispatcherService } from 'src/modules/integration/service/webhook-dispatcher.service';
import { NotificationService } from 'src/modules/notification/notification.service';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { ThemeService } from 'src/modules/theme/theme.service';
import { UserRepository } from 'src/modules/user/repository/user.repository';
import { CertificatePdfGenerator } from './pdf/certificate-pdf.generator';
import { CertificateRepository } from './repository/certificate.repository';
import { CertificateDocument } from './schemas/certificate.schema';

const VERIFY_CACHE_TTL_SECONDS = 300;

@Injectable()
export class CertificateService {
  private readonly logger = new Logger(CertificateService.name);

  constructor(
    private readonly certificateRepository: CertificateRepository,
    private readonly courseRepository: CourseRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly userRepository: UserRepository,
    private readonly tenantRepository: TenantRepository,
    private readonly themeService: ThemeService,
    private readonly pdfGenerator: CertificatePdfGenerator,
    private readonly cacheService: CacheService,
    @Inject(StorageAdapter) private readonly storage: StorageAdapter,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly configService?: ConfigService,
    @Optional()
    @Inject(forwardRef(() => WebhookDispatcherService))
    private readonly webhookDispatcher?: WebhookDispatcherService,
  ) {}

  private verifyCacheKey(credentialId: string): string {
    return `certificate:verify:${credentialId.trim().toUpperCase()}`;
  }

  private generateCredentialId(): string {
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    const stamp = Date.now().toString(36).slice(-4).toUpperCase();
    return `OLMS-${stamp}-${rand}`;
  }

  private defaultTemplate(): CertificateTemplateConfig {
    return {
      orientation: 'landscape',
      title: 'Certificate of Completion',
      subtitle: 'This is to certify that',
      showQrVerification: true,
    };
  }

  private async resolveVerifyBaseUrl(tenantId: string): Promise<string> {
    const domains =
      await this.tenantRepository.findDomainsByTenantLean(tenantId);
    const primaryDomain = domains.find((d) => d.is_primary) || domains[0];
    const isProd = process.env.NODE_ENV === 'production';

    if (
      primaryDomain?.host &&
      (isProd || !String(primaryDomain.host).toLowerCase().endsWith('.local'))
    ) {
      const protocol = isProd ? 'https' : 'http';
      return `${protocol}://${primaryDomain.host}`;
    }

    const clientOrigin =
      normalizeOriginUrl(
        this.configService?.get<string>('CLIENT_PAGE') ||
          process.env.CLIENT_HOMEPAGE,
      ) || 'http://localhost:3000';
    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    return tenant?.slug
      ? `${clientOrigin}/site/${encodeURIComponent(String(tenant.slug))}`
      : clientOrigin;
  }

  private toDetailDto(
    doc: CertificateDocument | Record<string, any>,
  ): CertificateDetail {
    return {
      id: String(doc._id),
      tenantId: String(doc.tenant_id),
      courseId: String(doc.course_id),
      userId: String(doc.user_id),
      enrollmentId: String(doc.enrollment_id),
      credentialId: doc.credential_id,
      recipientName: doc.recipient_name,
      courseTitle: doc.course_title,
      issuedAt: new Date(doc.issued_at).toISOString(),
      revoked: Boolean(doc.revoked),
      revokedReason: doc.revoked_reason,
      templateSnapshot: doc.template_snapshot || this.defaultTemplate(),
    };
  }

  async issueForCompletedEnrollment(
    tenantId: string,
    userId: string,
    courseId: string,
    options?: {
      recipientNameOverride?: string;
      adminOverride?: boolean;
      siteOrigin?: string;
    },
  ): Promise<CertificateDetail> {
    const [course, enrollment] = await Promise.all([
      this.courseRepository.findByIdLean(tenantId, courseId),
      this.enrollmentRepository.findEnrollmentLean(tenantId, courseId, userId),
    ]);

    if (!course) {
      throw new NotFoundException('Course not found');
    }
    if (!enrollment) {
      throw new NotFoundException('Enrollment not found for this course');
    }
    if (course.certificate_enabled === false && !options?.adminOverride) {
      throw new BadRequestException(
        'Certificates are disabled for this course',
      );
    }

    if (
      enrollment.status !== EnrollmentStatus.COMPLETED &&
      !options?.adminOverride
    ) {
      throw new BadRequestException(
        'Complete the course criteria before claiming your certificate',
      );
    }

    const existing = await this.certificateRepository.findByEnrollment(
      tenantId,
      String(enrollment._id),
    );
    if (existing) {
      return this.toDetailDto(existing);
    }

    const [user, compiledTheme, tenant] = await Promise.all([
      this.userRepository.findById(userId),
      this.themeService.getPublishedTheme(tenantId),
      this.tenantRepository.findByIdLean(tenantId),
    ]);

    const recipientName =
      options?.recipientNameOverride?.trim() ||
      [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() ||
      user?.email ||
      'OpenLMS Learner';

    const templateSnapshot: CertificateTemplateConfig = {
      ...this.defaultTemplate(),
      ...(compiledTheme.theme.certificateTemplate || {}),
    };

    const academyName =
      compiledTheme.theme.branding.brandName || tenant?.name || 'OpenLMS';
    const credentialId = this.generateCredentialId();
    const baseUrl =
      options?.siteOrigin || (await this.resolveVerifyBaseUrl(tenantId));
    const verifyUrl = `${baseUrl.replace(/\/$/, '')}/verify/${credentialId}`;
    const issuedAt = new Date();

    const pdfBuffer = await this.pdfGenerator.generatePdfBuffer({
      credentialId,
      recipientName,
      courseTitle: course.title,
      academyName,
      issuedAt,
      verifyUrl,
      primaryColor: compiledTheme.theme.colors.light.primary,
      template: templateSnapshot,
    });

    const assetKey = this.storage.buildTenantKey(
      tenantId,
      'certificates',
      `${credentialId}.pdf`,
    );

    try {
      await this.storage.uploadBuffer({
        key: assetKey,
        buffer: pdfBuffer,
        contentType: 'application/pdf',
      });
    } catch (err) {
      this.logger.warn(
        `Storage upload skipped/failed for certificate ${credentialId}: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }

    const created = await this.certificateRepository.createCertificate({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      user_id: new Types.ObjectId(userId),
      enrollment_id: new Types.ObjectId(String(enrollment._id)),
      credential_id: credentialId,
      recipient_name: recipientName,
      course_title: course.title,
      issued_at: issuedAt,
      pdf_asset_key: assetKey,
      template_snapshot: templateSnapshot,
      revoked: false,
    });

    if (user?.email && this.notificationService) {
      this.notificationService
        .sendCertificateEarnedEmail(
          tenantId,
          user.email,
          recipientName,
          course.title,
          credentialId,
          baseUrl,
        )
        .catch((err) => {
          this.logger.warn(
            `Certificate email failed for ${credentialId}: ${
              err instanceof Error ? err.message : 'unknown'
            }`,
          );
        });
    }

    if (this.webhookDispatcher) {
      this.webhookDispatcher
        .dispatchEvent(tenantId, WebhookEventType.CERTIFICATE_ISSUED, {
          certificateId: String(created._id),
          credentialId,
          courseId,
          courseTitle: course.title,
          userId,
          recipientName,
          issuedAt: issuedAt.toISOString(),
          verifyUrl,
        })
        .catch(() => {});
    }

    return this.toDetailDto(created);
  }

  async downloadPdfBuffer(
    tenantId: string,
    actor: AuthenticatedActor,
    credentialId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const cert = await this.certificateRepository.findByCredentialIdInTenant(
      tenantId,
      credentialId,
    );
    if (!cert) {
      throw new NotFoundException('Certificate not found');
    }

    const canManage =
      actor.isSuperAdmin ||
      actor.permissions.includes(Permission.CERTIFICATE_ISSUE);
    if (!canManage && String(cert.user_id) !== actor.userId) {
      throw new ForbiddenException('You do not have access to this certificate');
    }

    const [compiledTheme, tenant, baseUrl] = await Promise.all([
      this.themeService.getPublishedTheme(tenantId),
      this.tenantRepository.findByIdLean(tenantId),
      this.resolveVerifyBaseUrl(tenantId),
    ]);

    const academyName =
      compiledTheme.theme.branding.brandName || tenant?.name || 'OpenLMS';

    const buffer = await this.pdfGenerator.generatePdfBuffer({
      credentialId: cert.credential_id,
      recipientName: cert.recipient_name,
      courseTitle: cert.course_title,
      academyName,
      issuedAt: new Date(cert.issued_at),
      verifyUrl: `${baseUrl.replace(/\/$/, '')}/verify/${cert.credential_id}`,
      primaryColor: compiledTheme.theme.colors.light.primary,
      template: cert.template_snapshot || this.defaultTemplate(),
    });

    return {
      buffer,
      filename: `certificate-${cert.credential_id}.pdf`,
    };
  }

  async verifyPublicCredential(
    credentialId: string,
  ): Promise<PublicCertificateVerification> {
    const normalizedId = credentialId.trim().toUpperCase();
    return this.cacheService.getOrSet(
      this.verifyCacheKey(normalizedId),
      VERIFY_CACHE_TTL_SECONDS,
      async () => {
        const cert =
          await this.certificateRepository.findByCredentialIdPublic(
            normalizedId,
          );
        if (!cert) {
          throw new NotFoundException('Certificate credential not found');
        }

        const tenantId = String(cert.tenant_id);
        const [tenant, compiledTheme, baseUrl] = await Promise.all([
          this.tenantRepository.findByIdLean(tenantId),
          this.themeService.getPublishedTheme(tenantId),
          this.resolveVerifyBaseUrl(tenantId),
        ]);

        const verifyUrl = `${baseUrl.replace(/\/$/, '')}/verify/${cert.credential_id}`;
        const qrSvg =
          cert.template_snapshot?.showQrVerification !== false
            ? await this.pdfGenerator.generateQrSvg(verifyUrl)
            : undefined;

        return {
          credentialId: cert.credential_id,
          recipientName: cert.recipient_name,
          courseTitle: cert.course_title,
          academyName:
            compiledTheme.theme.branding.brandName ||
            tenant?.name ||
            'OpenLMS Academy',
          academySlug: tenant?.slug || '',
          academyLogoUrl: compiledTheme.theme.branding.logoLightUrl,
          issuedAt: new Date(cert.issued_at).toISOString(),
          revoked: Boolean(cert.revoked),
          revokedReason: cert.revoked_reason,
          verifyUrl,
          qrSvg,
          templateSnapshot: cert.template_snapshot || this.defaultTemplate(),
        };
      },
    );
  }

  async revokeCertificate(
    tenantId: string,
    credentialId: string,
    reason: string,
  ): Promise<CertificateDetail> {
    const cert = await this.certificateRepository.findByCredentialIdInTenant(
      tenantId,
      credentialId,
    );
    if (!cert) {
      throw new NotFoundException('Certificate not found');
    }

    cert.revoked = true;
    cert.revoked_reason = reason;
    await this.certificateRepository.saveCertificate(cert);
    await this.cacheService.del(this.verifyCacheKey(cert.credential_id));
    return this.toDetailDto(cert);
  }

  async listMyCertificates(tenantId: string, userId: string) {
    const docs = await this.certificateRepository.listByUserInTenant(
      tenantId,
      userId,
    );
    return docs.map((d) => this.toDetailDto(d));
  }

  async listTenantCertificates(tenantId: string) {
    const docs = await this.certificateRepository.listByTenant(tenantId);
    return docs.map((d) => this.toDetailDto(d));
  }
}
