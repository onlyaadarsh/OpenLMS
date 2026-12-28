import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as nodemailer from 'nodemailer';
import { z } from 'zod';

const WelcomeEmailConfigSchema = z.object({
  version: z.number().int().min(1).optional(),
  subject: z.string().trim().min(1).max(200),
  eyebrow: z.string().trim().min(1).max(80).optional(),
  heading: z.string().trim().min(1).max(200),
  greeting: z.string().trim().min(1).max(160),
  bodyParagraphs: z.array(z.string().trim().min(1)).min(1),
  ctaLabel: z.string().trim().min(1).max(80),
  ctaPath: z.string().trim().min(1).max(200).default('/workspace'),
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#2563eb'),
  footerNote: z.string().trim().max(400).optional(),
  textBody: z.string().trim().optional(),
});

export type PlatformWelcomeEmailConfig = z.infer<
  typeof WelcomeEmailConfigSchema
>;

export interface SendPlatformWelcomeEmailInput {
  to: string;
  customerName?: string;
  planName: string;
  billingCycle: 'monthly' | 'annual';
  amount: number;
  currency: string;
  orderId: string;
  periodEnd?: Date;
}

@Injectable()
export class PlatformWelcomeEmailService {
  private readonly logger = new Logger(PlatformWelcomeEmailService.name);
  private transporter: nodemailer.Transporter | null = null;
  private cachedConfig: {
    filePath: string;
    mtimeMs: number;
    config: PlatformWelcomeEmailConfig;
  } | null = null;

  constructor(@Optional() private readonly configService?: ConfigService) {
    const smtpHost = this.getConfigString('SMTP_HOST');
    if (smtpHost) {
      const port = Number(this.getConfigString('SMTP_PORT') || 587);
      const user = this.getConfigString('SMTP_USER');
      const pass = this.getConfigString('SMTP_PASS');

      this.transporter = nodemailer.createTransport({
        host: smtpHost,
        port,
        secure: port === 465,
        auth: user && pass ? { user, pass } : undefined,
      });
    }
  }

  private getConfigString(key: string): string {
    return (
      this.configService?.get<string>(key) ??
      process.env[key] ??
      ''
    )
      .toString()
      .trim();
  }

  isEnabled(): boolean {
    const raw = this.getConfigString('PLATFORM_WELCOME_EMAIL_ENABLED');
    if (!raw) return true;
    return raw.toLowerCase() === 'true';
  }

  private resolveConfigFilePath(): string | null {
    const explicit = this.getConfigString('PLATFORM_WELCOME_EMAIL_CONFIG_PATH');
    if (explicit) {
      const resolved = path.isAbsolute(explicit)
        ? explicit
        : path.resolve(process.cwd(), explicit);
      if (fs.existsSync(resolved)) {
        return resolved;
      }
      this.logger.warn(
        `Configured welcome email template file not found: ${resolved}`,
      );
      return null;
    }

    const candidates = [
      path.resolve(process.cwd(), 'platform-welcome-email.config.json'),
      path.resolve(
        process.cwd(),
        'apps/api/platform-welcome-email.config.json',
      ),
      path.resolve(__dirname, '../../../platform-welcome-email.config.json'),
      path.resolve(__dirname, '../../../../platform-welcome-email.config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  loadTemplateConfig(): PlatformWelcomeEmailConfig | null {
    const filePath = this.resolveConfigFilePath();
    if (!filePath) {
      return null;
    }
    try {
      const stat = fs.statSync(filePath);
      if (
        this.cachedConfig &&
        this.cachedConfig.filePath === filePath &&
        this.cachedConfig.mtimeMs === stat.mtimeMs
      ) {
        return this.cachedConfig.config;
      }
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = WelcomeEmailConfigSchema.parse(JSON.parse(raw));
      this.cachedConfig = {
        filePath,
        mtimeMs: stat.mtimeMs,
        config: parsed,
      };
      return parsed;
    } catch (error) {
      this.logger.warn(
        `Failed to load platform welcome email config from ${filePath}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  private escapeHtml(value: string): string {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private interpolate(
    template: string,
    vars: Record<string, string>,
    escapeForHtml: boolean,
  ): string {
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key) => {
      const value = vars[key] ?? '';
      return escapeForHtml ? this.escapeHtml(value) : value;
    });
  }

  private sanitizeDisplayName(name: string): string {
    return String(name || 'Platform')
      .replace(/[\r\n"<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private formatAmount(amount: number, currency: string): string {
    const code = (currency || 'INR').toUpperCase();
    try {
      return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
        style: 'currency',
        currency: code,
        maximumFractionDigits: 2,
      }).format(amount);
    } catch {
      return `${code} ${amount.toFixed(2)}`;
    }
  }

  private buildEmailUrl(ctaPath: string): string {
    const base = (
      this.getConfigString('PLATFORM_APP_URL') ||
      this.getConfigString('CLIENT_HOMEPAGE') ||
      'http://localhost:3000'
    ).replace(/\/$/, '');
    if (/^https?:\/\//i.test(ctaPath)) {
      return ctaPath;
    }
    const normalizedPath = ctaPath.startsWith('/') ? ctaPath : `/${ctaPath}`;
    return `${base}${normalizedPath}`;
  }

  async sendWelcomeEmail(
    input: SendPlatformWelcomeEmailInput,
  ): Promise<{ sent: boolean; skipped?: boolean; reason?: string }> {
    if (!this.isEnabled()) {
      return { sent: false, skipped: true, reason: 'disabled' };
    }
    if (!input.to) {
      return { sent: false, skipped: true, reason: 'missing_recipient' };
    }
    const template = this.loadTemplateConfig();
    if (!template) {
      this.logger.warn(
        `Skipping platform welcome email for ${input.orderId}: template config not found or invalid`,
      );
      return { sent: false, skipped: true, reason: 'missing_template_config' };
    }

    const brandName =
      this.getConfigString('PLATFORM_BRAND_NAME') || 'OpenLMS';
    const supportEmail =
      this.getConfigString('PLATFORM_SUPPORT_EMAIL') ||
      this.getConfigString('SMTP_FROM') ||
      '';
    const fromEmail =
      this.getConfigString('SMTP_FROM') ||
      this.getConfigString('SMTP_USER') ||
      'noreply@openlms.local';
    const customerName =
      (input.customerName || '').trim() || input.to.split('@')[0] || 'there';
    const appUrl = this.buildEmailUrl(template.ctaPath);
    const periodEndFormatted = input.periodEnd
      ? input.periodEnd.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : '';
    const amountFormatted = this.formatAmount(input.amount, input.currency);

    const vars: Record<string, string> = {
      customerName,
      planName: input.planName,
      billingCycle:
        input.billingCycle === 'annual' ? 'Annual' : 'Monthly',
      amountFormatted,
      orderId: input.orderId,
      periodEnd: periodEndFormatted,
      appUrl,
      brandName,
      supportEmail,
    };

    const subject = this.interpolate(template.subject, vars, false);
    const safeEyebrow = template.eyebrow
      ? this.interpolate(template.eyebrow, vars, true)
      : '';
    const safeHeading = this.interpolate(template.heading, vars, true);
    const safeGreeting = this.interpolate(template.greeting, vars, true);
    const safeParagraphs = template.bodyParagraphs.map((p) =>
      this.interpolate(p, vars, true),
    );
    const safeCtaLabel = this.interpolate(template.ctaLabel, vars, true);
    const safeFooterNote = template.footerNote
      ? this.interpolate(template.footerNote, vars, true)
      : '';
    const safeAppUrl = this.escapeHtml(appUrl);
    const accent = template.accentColor || '#2563eb';

    const detailRows = [
      ['Plan', this.escapeHtml(vars.planName)],
      ['Billing Cycle', this.escapeHtml(vars.billingCycle)],
      ['Amount Paid', this.escapeHtml(vars.amountFormatted)],
      ['Order ID', this.escapeHtml(vars.orderId)],
      ...(vars.periodEnd
        ? [['Valid Until', this.escapeHtml(vars.periodEnd)]]
        : []),
    ];

    const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px 16px;border-top:4px solid ${accent};">
                ${safeEyebrow ? `<p style="margin:0 0 8px;font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${accent};">${safeEyebrow}</p>` : ''}
                <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:700;color:#09090b;">${safeHeading}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 32px 24px;font-size:14px;line-height:1.6;color:#3f3f46;">
                <p style="margin:0 0 12px;">${safeGreeting}</p>
                ${safeParagraphs.map((p) => `<p style="margin:0 0 12px;">${p}</p>`).join('\n                ')}
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background-color:#fafafa;border:1px solid #e4e4e7;border-radius:8px;">
                  ${detailRows
                    .map(
                      ([label, val]) =>
                        `<tr><td style="padding:9px 14px;font-size:12px;color:#71717a;border-bottom:1px solid #f4f4f5;">${label}</td><td align="right" style="padding:9px 14px;font-size:12px;font-weight:600;color:#18181b;border-bottom:1px solid #f4f4f5;">${val}</td></tr>`,
                    )
                    .join('\n                  ')}
                </table>
                <p style="margin:24px 0 8px;">
                  <a href="${safeAppUrl}" style="display:inline-block;padding:11px 22px;background-color:${accent};color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">${safeCtaLabel}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background-color:#fafafa;border-top:1px solid #e4e4e7;font-size:12px;line-height:1.5;color:#71717a;">
                ${safeFooterNote ? `<p style="margin:0 0 4px;">${safeFooterNote}</p>` : ''}
                <p style="margin:0;">${this.escapeHtml(brandName)}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

    const text = template.textBody
      ? this.interpolate(template.textBody, vars, false)
      : [
          this.interpolate(template.heading, vars, false),
          '',
          this.interpolate(template.greeting, vars, false),
          '',
          ...template.bodyParagraphs.map((p) =>
            this.interpolate(p, vars, false),
          ),
          '',
          `Plan: ${vars.planName}`,
          `Billing Cycle: ${vars.billingCycle}`,
          `Amount Paid: ${vars.amountFormatted}`,
          `Order ID: ${vars.orderId}`,
          ...(vars.periodEnd ? [`Valid Until: ${vars.periodEnd}`] : []),
          '',
          `${this.interpolate(template.ctaLabel, vars, false)}: ${appUrl}`,
          ...(template.footerNote
            ? ['', this.interpolate(template.footerNote, vars, false)]
            : []),
        ].join('\n');

    if (!this.transporter) {
      this.logger.log(
        `[SMTP simulated] Platform welcome email to=${input.to} subject="${subject}" order=${input.orderId}`,
      );
      return { sent: true, skipped: true, reason: 'smtp_unconfigured' };
    }

    await this.transporter.sendMail({
      from: `"${this.sanitizeDisplayName(brandName)}" <${fromEmail}>`,
      to: input.to,
      subject,
      text,
      html,
      ...(supportEmail ? { replyTo: supportEmail } : {}),
    });

    this.logger.log(
      `Sent platform welcome email to=${input.to} order=${input.orderId} plan=${input.planName}`,
    );
    return { sent: true };
  }
}
