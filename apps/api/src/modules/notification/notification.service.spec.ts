import { Types } from 'mongoose';
import { EmailTemplateType } from '@openlms/types';
import { createDefaultThemeConfig } from '@openlms/theme';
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
});
