import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { Types } from 'mongoose';
import { EmailTemplateType } from '@openlms/types';
import { createDefaultThemeConfig } from '@openlms/theme';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { assertSafeSmtpHost } from 'src/modules/payment/security/ssrf-guard';
import { EmailDeliveryStatus } from './schemas/email-log.schema';
import { NotificationRepository } from './repository/notification.repository';
import { NotificationService } from './notification.service';
import { buildBrandedTransactionalEmail } from './templates/transactional-email.builder';

describe('NotificationService & Branded Email Builder', () => {
  const tenantId = new Types.ObjectId().toHexString();

  it('renders tenant-branded HTML emails with XSS escaping and copy overrides', () => {
    const theme = createDefaultThemeConfig('Acme Leadership Academy');
    theme.colors.light.primary = '221 83% 53%';
    theme.emailTheme = {
      headerBackgroundColor: '#1d4ed8',
      footerText: 'Acme Learning Desk',
      replyToEmail: 'help@acme.edu',
    };

    const rendered = buildBrandedTransactionalEmail({
      type: EmailTemplateType.CERTIFICATE_EARNED,
      theme,
      copy: { 'certificate.title': 'Executive Credential' },
      recipientName: 'Ada <script>alert(1)</script>',
      courseTitle: 'Systems Strategy',
      credentialId: 'OLMS-XYZ-123',
      siteOrigin: 'https://learn.acme.edu',
    });

    expect(rendered.subject).toContain('Executive Credential');
    expect(rendered.html).toContain('Acme Leadership Academy');
    expect(rendered.html).toContain('#1d4ed8');
    expect(rendered.html).toContain('Acme Learning Desk');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(rendered.html).toContain('https://learn.acme.edu/verify/OLMS-XYZ-123');
  });

  it('logs simulated emails cleanly when SMTP_HOST is unset', async () => {
    const oldHost = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;

    try {
      const repoMock: any = {
        createLog: jest.fn(async (payload: any) => ({
          _id: new Types.ObjectId(),
          ...payload,
        })),
      };

      const themeServiceMock: any = {
        getPublishedTheme: jest.fn(async () => ({
          theme: createDefaultThemeConfig('Academy'),
          copy: { 'course.singular': 'Workshop' },
        })),
      };

      const service = new NotificationService(repoMock, themeServiceMock);
      const log = await service.sendCertificateEarnedEmail(
        tenantId,
        'ada@example.com',
        'Ada Lovelace',
        'Systems Strategy',
        'OLMS-CERT-1',
      );

      expect(log.status).toBe(EmailDeliveryStatus.SIMULATED);
      expect(log.recipient_email).toBe('ada@example.com');
      expect(repoMock.createLog).toHaveBeenCalledTimes(1);
    } finally {
      if (oldHost !== undefined) {
        process.env.SMTP_HOST = oldHost;
      }
    }
  });

  it('sends branded password reset emails while redacting reset tokens from persisted email logs', async () => {
    const oldHost = process.env.SMTP_HOST;
    delete process.env.SMTP_HOST;

    try {
      const repoMock: any = {
        createLog: jest.fn(async (payload: any) => ({
          _id: new Types.ObjectId(),
          ...payload,
        })),
      };

      const themeServiceMock: any = {
        getPublishedTheme: jest.fn(async () => ({
          theme: createDefaultThemeConfig('Academy'),
          copy: {},
        })),
      };

      const service = new NotificationService(repoMock, themeServiceMock);
      const secretToken = 'secret-reset-token-1234567890abcdef';
      const log: any = await service.sendPasswordResetEmail(
        tenantId,
        'ada@example.com',
        'Ada Lovelace',
        `https://academy.openlms.local/reset-password?token=${secretToken}`,
        'https://academy.openlms.local',
      );

      expect(log.status).toBe(EmailDeliveryStatus.SIMULATED);
      expect(log.template_type).toBe(EmailTemplateType.PASSWORD_RESET);
      expect(log.preview_html).toContain('?token=[REDACTED]');
      expect(log.preview_html).not.toContain(secretToken);
    } finally {
      if (oldHost !== undefined) {
        process.env.SMTP_HOST = oldHost;
      }
    }
  });

  it('embeds uploaded tenant logo as inline PNG CID attachment when sending via SMTP', async () => {
    const repoMock: any = {
      createLog: jest.fn(async (payload: any) => ({
        _id: new Types.ObjectId(),
        ...payload,
      })),
    };

    const theme = createDefaultThemeConfig('TheCoder');
    theme.branding.logoLightUrl = `/api/v1/storage/public?key=${encodeURIComponent(
      `tenants/${tenantId}/brand/logo.png`,
    )}`;

    const themeServiceMock: any = {
      getPublishedTheme: jest.fn(async () => ({
        theme,
        copy: {},
      })),
    };

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const storageMock: any = {
      getObjectBuffer: jest.fn(async () => pngHeader),
    };

    const sendMail = jest.fn(async (_mail: any) => ({ messageId: 'msg-1' }));
    const service = new NotificationService(
      repoMock,
      themeServiceMock,
      undefined,
      storageMock,
    );
    (service as any).transporter = { sendMail };

    const log: any = await service.sendWelcomeEmail(
      tenantId,
      'ada@example.com',
      'Ada Lovelace',
      'http://localhost:3000',
    );

    expect(storageMock.getObjectBuffer).toHaveBeenCalledWith(
      `tenants/${tenantId}/brand/logo.png`,
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mailArgs = sendMail.mock.calls[0][0];
    expect(mailArgs.html).toContain('src="cid:openlms-brand-logo"');
    expect(mailArgs.attachments).toHaveLength(1);
    expect(mailArgs.attachments[0]).toMatchObject({
      cid: 'openlms-brand-logo',
      contentType: 'image/png',
      contentDisposition: 'inline',
    });
    expect(log.preview_html).toContain(
      `http://localhost:3000/api/v1/storage/public?key=tenants%2F${tenantId}%2Fbrand%2Flogo.png`,
    );
  });

  it('paginates delivery audit logs directly in MongoDB via skip, limit, and countDocuments', async () => {
    const lean = jest.fn().mockResolvedValue([{ _id: 'log-11' }]);
    const select = jest.fn().mockReturnValue({ lean });
    const limit = jest.fn().mockReturnValue({ select });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    const find = jest.fn().mockReturnValue({ sort });
    const countDocuments = jest.fn().mockResolvedValue(23);

    const repo = new NotificationRepository({
      find,
      countDocuments,
    } as any);

    const result = await repo.listLogsByTenant(tenantId, {
      page: 2,
      limit: 10,
    });

    expect(find).toHaveBeenCalledWith({
      tenant_id: new Types.ObjectId(tenantId),
    });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(skip).toHaveBeenCalledWith(10);
    expect(limit).toHaveBeenCalledWith(10);
    expect(select).toHaveBeenCalledWith('-preview_html');
    expect(countDocuments).toHaveBeenCalledWith({
      tenant_id: new Types.ObjectId(tenantId),
    });
    expect(result).toEqual({
      items: [{ _id: 'log-11' }],
      total: 23,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
  });

  it('encrypts tenant SMTP passwords, masks secrets, blocks SSRF hosts, and sends white-label receipts', async () => {
    let storedConfig: Record<string, any> | null = null;
    const repoMock: any = {
      findSmtpConfigByTenant: jest.fn(async () => storedConfig),
      upsertSmtpConfig: jest.fn(async (_tid: string, data: any) => {
        storedConfig = { ...(storedConfig || {}), ...data };
        return storedConfig;
      }),
      createLog: jest.fn(async (payload: any) => ({
        _id: new Types.ObjectId(),
        ...payload,
      })),
    };
    const themeServiceMock: any = {
      getPublishedTheme: jest.fn(async () => ({
        theme: createDefaultThemeConfig('TheCoder Academy'),
        copy: {},
      })),
    };
    const tenantRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: new Types.ObjectId(tenantId),
        slug: 'thecoder',
      })),
      findDomainsByTenantLean: jest.fn(async () => [
        { host: 'learn.thecoder.in', is_primary: true, dns_verified: true },
      ]),
    };

    const configService = new ConfigService({
      CLIENT_PAGE: 'https://app.classroot.in',
      CREDENTIALS_ENCRYPTION_KEY: 'unit-test-encryption-secret',
      SMTP_FROM: 'openlms@billionlogic.com',
    });
    const cryptoSvc = new CredentialEncryptionService(configService);

    expect(() => assertSafeSmtpHost('127.0.0.1', false)).toThrow(
      BadRequestException,
    );
    expect(() => assertSafeSmtpHost('169.254.169.254', false)).toThrow(
      BadRequestException,
    );
    expect(() => assertSafeSmtpHost('mail.internal', false)).toThrow(
      BadRequestException,
    );

    const service = new NotificationService(
      repoMock,
      themeServiceMock,
      configService,
      undefined,
      cryptoSvc,
      tenantRepoMock,
    );

    // Save with raw secret
    const saved = await service.upsertSmtpConfig(tenantId, {
      enabled: true,
      smtpHost: 'smtp.resend.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUsername: 'resend',
      smtpPassword: 're_live_supersecret_9876',
      fromName: 'TheCoder Academy',
      fromEmail: 'hello@thecoder.in',
      replyToEmail: 'support@thecoder.in',
    });

    expect(saved.configured).toBe(true);
    expect(saved.hasPassword).toBe(true);
    expect(saved.passwordPreview).toBe('••••9876');
    expect(JSON.stringify(saved)).not.toContain('re_live_supersecret_9876');
    expect(storedConfig?.smtp_password_encrypted).toMatch(/^v1:/);

    // Updating without re-entering password preserves encrypted credential
    const updated = await service.upsertSmtpConfig(tenantId, {
      enabled: true,
      smtpHost: 'smtp.resend.com',
      smtpPort: 465,
      smtpSecure: true,
      smtpUsername: 'resend',
      fromName: 'TheCoder Official',
      fromEmail: 'hello@thecoder.in',
    });
    expect(updated.passwordPreview).toBe('••••9876');

    const tenantSendMail = jest.fn(async () => ({ messageId: 'whitelabel-1' }));
    const createTransportSpy = jest
      .spyOn(nodemailer, 'createTransport')
      .mockReturnValue({ sendMail: tenantSendMail } as any);

    try {
      const receiptLog: any = await service.sendEnrollmentReceiptEmail(
        tenantId,
        'student@example.com',
        'Ada',
        'Systems 101',
        'systems-101',
        '₹2,999',
      );

      expect(createTransportSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'smtp.resend.com',
          port: 465,
          secure: true,
          auth: { user: 'resend', pass: 're_live_supersecret_9876' },
        }),
      );
      expect(tenantSendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'TheCoder Official <hello@thecoder.in>',
          to: 'student@example.com',
        }),
      );
      const sentMailArg = (tenantSendMail.mock.calls[0] as any)[0];
      expect(sentMailArg.html).toContain('https://learn.thecoder.in');
      expect(receiptLog.metadata).toMatchObject({
        transport: 'tenant_smtp',
        fromEmail: 'hello@thecoder.in',
      });
    } finally {
      createTransportSpy.mockRestore();
    }
  });

  it('blocks white-label SMTP on Free/Demo plans when SAAS_PLANS_ENABLED=true and falls back on downgrade', async () => {
    let allowSmtp = false;
    let currentPlan = 'free';
    const tenantServiceMock: any = {
      isSaasPlansEnabled: jest.fn(() => true),
      getTenantDetails: jest.fn(async () => ({
        plan: currentPlan,
        entitlements: { whiteLabelSmtp: allowSmtp },
      })),
    };
    const repoMock: any = {
      findSmtpConfigByTenant: jest.fn(async () => ({
        enabled: true,
        smtp_host: 'smtp.resend.com',
        smtp_port: 465,
        smtp_secure: true,
        smtp_username: 'resend',
        smtp_password_encrypted: 'encrypted-secret',
        from_email: 'hello@academy.in',
        from_name: 'Academy',
      })),
      upsertSmtpConfig: jest.fn(async () => ({})),
    };
    const themeServiceMock: any = {
      getPublishedTheme: jest.fn(async () => ({
        theme: createDefaultThemeConfig('Free Academy'),
        copy: {},
      })),
    };
    const service = new NotificationService(
      repoMock,
      themeServiceMock,
      new ConfigService({}),
      undefined,
      undefined,
      undefined,
      tenantServiceMock,
    );

    // 1. Blocked on Free plan
    await expect(
      service.upsertSmtpConfig(tenantId, {
        enabled: true,
        smtpHost: 'smtp.resend.com',
        smtpPort: 465,
        smtpSecure: true,
        smtpUsername: 'resend',
        smtpPassword: 'secret',
        fromName: 'Free Academy',
        fromEmail: 'hello@academy.in',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.verifySmtpConfig(tenantId, 'owner@academy.in'),
    ).rejects.toThrow(ForbiddenException);

    // 2. Runtime send falls back when plan lacks whiteLabelSmtp
    expect(await (service as any).resolveTenantMailTransport(tenantId)).toBeNull();

    // 3. Allowed on Starter plan
    allowSmtp = true;
    currentPlan = 'starter';
    await expect(
      service.upsertSmtpConfig(tenantId, {
        enabled: true,
        smtpHost: 'smtp.resend.com',
        smtpPort: 465,
        smtpSecure: true,
        smtpUsername: 'resend',
        smtpPassword: 'secret',
        fromName: 'Starter Academy',
        fromEmail: 'hello@academy.in',
      }),
    ).resolves.toBeDefined();
    expect(repoMock.upsertSmtpConfig).toHaveBeenCalledTimes(1);
  });
});
