import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PlatformWelcomeEmailService } from './platform-welcome-email.service';

describe('PlatformWelcomeEmailService', () => {
  it('loads welcome email template from config file and interpolates placeholders safely', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openlms-welcome-'));
    const configPath = path.join(tmpDir, 'welcome.json');
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        subject: 'Welcome to {{brandName}} — {{planName}}',
        heading: 'Hello {{customerName}}',
        greeting: 'Hi {{customerName}},',
        bodyParagraphs: ['Your {{planName}} plan ({{billingCycle}}) is ready.'],
        ctaLabel: 'Open Console',
        ctaPath: '/workspace',
        accentColor: '#2563eb',
        footerNote: 'Contact {{supportEmail}}',
      }),
    );

    const sendMailMock = jest.fn(async () => ({ messageId: 'msg-1' }));
    const service = new PlatformWelcomeEmailService(
      new ConfigService({
        PLATFORM_WELCOME_EMAIL_ENABLED: 'true',
        PLATFORM_WELCOME_EMAIL_CONFIG_PATH: configPath,
        PLATFORM_BRAND_NAME: 'ClassRoot',
        PLATFORM_SUPPORT_EMAIL: 'support@classroot.in',
        PLATFORM_APP_URL: 'https://app.classroot.in',
        SMTP_FROM: 'noreply@classroot.in',
      }),
    );
    (service as any).transporter = { sendMail: sendMailMock };

    try {
      const result = await service.sendWelcomeEmail({
        to: 'ada@academy.in',
        customerName: 'Ada <Admin>',
        planName: 'Starter',
        billingCycle: 'monthly',
        amount: 999,
        currency: 'INR',
        orderId: 'ord_123',
        periodEnd: new Date('2027-01-28T00:00:00Z'),
      });

      expect(result).toEqual({ sent: true });
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      const sentMail = (sendMailMock.mock.calls[0] as unknown as [any])[0];
      expect(sentMail.subject).toBe('Welcome to ClassRoot — Starter');
      expect(sentMail.from).toBe('"ClassRoot" <noreply@classroot.in>');
      expect(sentMail.html).toContain('Ada &lt;Admin&gt;');
      expect(sentMail.html).not.toContain('Ada <Admin>');
      expect(sentMail.html).toContain('https://app.classroot.in/workspace');
      expect(sentMail.html).toContain('ord_123');
      expect(sentMail.html).toContain('support@classroot.in');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('skips cleanly when PLATFORM_WELCOME_EMAIL_ENABLED=false', async () => {
    const service = new PlatformWelcomeEmailService(
      new ConfigService({
        PLATFORM_WELCOME_EMAIL_ENABLED: 'false',
      }),
    );
    const result = await service.sendWelcomeEmail({
      to: 'ada@academy.in',
      planName: 'Starter',
      billingCycle: 'monthly',
      amount: 999,
      currency: 'INR',
      orderId: 'ord_skip',
    });
    expect(result).toEqual({ sent: false, skipped: true, reason: 'disabled' });
  });
});
