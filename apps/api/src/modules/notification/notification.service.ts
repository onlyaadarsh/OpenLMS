import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import * as nodemailer from 'nodemailer';
import { EmailTemplateType, PreviewEmailInput } from '@openlms/types';
import { createDefaultThemeConfig } from '@openlms/theme';
import { normalizeOriginUrl } from 'src/modules/common/utils/request-origin';
import { ThemeService } from 'src/modules/theme/theme.service';
import { NotificationRepository } from './repository/notification.repository';
import { EmailDeliveryStatus } from './schemas/email-log.schema';
import { buildBrandedTransactionalEmail } from './templates/transactional-email.builder';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly themeService: ThemeService,
    @Optional() private readonly configService?: ConfigService,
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
    const compiled = await this.themeService.getPublishedTheme(tenantId);
    return buildBrandedTransactionalEmail({
      type: input.type,
      theme: compiled.theme,
      copy: compiled.copy,
      recipientName: input.recipientName,
      courseTitle: input.courseTitle,
      amountLabel: input.amountLabel,
      credentialId: input.credentialId,
      siteOrigin: siteOrigin || this.defaultSiteOrigin(),
    });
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
    const compiled = await this.themeService.getPublishedTheme(tenantId);
    const rendered = buildBrandedTransactionalEmail({
      type: input.type,
      theme: compiled.theme,
      copy: compiled.copy,
      recipientName: input.recipientName,
      courseTitle: input.courseTitle,
      courseSlug: input.courseSlug,
      amountLabel: input.amountLabel,
      credentialId: input.credentialId,
      resetUrl: input.resetUrl,
      siteOrigin: input.siteOrigin || this.defaultSiteOrigin(),
    });

    const fromAddress =
      this.configService?.get<string>('SMTP_FROM') ??
      process.env.SMTP_FROM ??
      'noreply@openlms.local';
    const previewHtml = this.sanitizePreviewHtml(input.type, rendered.html);

    if (!this.transporter) {
      this.logger.log(
        `SMTP_HOST not set — recorded simulated "${input.type}" email to ${toEmail}`,
      );
      return this.notificationRepository.createLog({
        tenant_id: new Types.ObjectId(tenantId),
        recipient_email: toEmail,
        template_type: input.type,
        subject: rendered.subject,
        status: EmailDeliveryStatus.SIMULATED,
        preview_html: previewHtml,
        metadata: { credentialId: input.credentialId },
      });
    }

    try {
      const info = await this.transporter.sendMail({
        from: `${compiled.theme.branding.brandName} <${fromAddress}>`,
        to: toEmail,
        replyTo: compiled.theme.emailTheme?.replyToEmail,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
      });

      return this.notificationRepository.createLog({
        tenant_id: new Types.ObjectId(tenantId),
        recipient_email: toEmail,
        template_type: input.type,
        subject: rendered.subject,
        status: EmailDeliveryStatus.SENT,
        message_id: info.messageId,
        preview_html: previewHtml,
        metadata: { credentialId: input.credentialId },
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

  async listLogs(tenantId: string) {
    return this.notificationRepository.listLogsByTenant(tenantId);
  }
}
