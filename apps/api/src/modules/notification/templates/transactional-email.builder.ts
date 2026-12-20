import { parseColorToRgb } from '@openlms/theme';
import { EmailTemplateType, type ThemeConfig } from '@openlms/types';

export function resolveSafeHexColor(
  color: string | undefined,
  fallbackHex: string,
): string {
  if (!color) return fallbackHex;
  try {
    const { r, g, b } = parseColorToRgb(color);
    return `#${[r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')}`;
  } catch {
    return fallbackHex;
  }
}

function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RenderedEmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface BuildBrandedEmailInput {
  type: EmailTemplateType;
  theme: ThemeConfig;
  copy: Record<string, string>;
  recipientName: string;
  siteOrigin: string;
  courseTitle?: string;
  courseSlug?: string;
  amountLabel?: string;
  credentialId?: string;
  resetUrl?: string;
  logoSrcOverride?: string;
}

export function buildBrandedTransactionalEmail(
  input: BuildBrandedEmailInput,
): RenderedEmailContent {
  const brandName = input.theme.branding.brandName || 'OpenLMS';
  const primaryHex = resolveSafeHexColor(
    input.theme.emailTheme?.headerBackgroundColor ||
      input.theme.colors.light.primary,
    '#2563eb',
  );
  const primaryFgHex = resolveSafeHexColor(
    input.theme.colors.light.primaryForeground,
    '#ffffff',
  );
  const bgHex = resolveSafeHexColor(input.theme.colors.light.muted, '#f8fafc');
  const cardBgHex = resolveSafeHexColor(
    input.theme.colors.light.card,
    '#ffffff',
  );
  const fgHex = resolveSafeHexColor(
    input.theme.colors.light.foreground,
    '#0f172a',
  );
  const mutedFgHex = resolveSafeHexColor(
    input.theme.colors.light.mutedForeground,
    '#475569',
  );

  const courseTerm = input.copy['course.singular'] || 'Course';
  const certificateTerm =
    input.copy['certificate.title'] || 'Certificate of Completion';
  const footerText =
    input.theme.emailTheme?.footerText ||
    input.theme.navigation.footerText ||
    `Sent by ${brandName}`;

  const safeOrigin = input.siteOrigin.replace(/\/$/, '');
  const safeName = escapeHtml(input.recipientName || 'Learner');
  const safeBrand = escapeHtml(brandName);

  let subject = '';
  let heading = '';
  let bodyParagraphs: string[] = [];
  let ctaLabel = '';
  let ctaHref = safeOrigin;

  switch (input.type) {
    case EmailTemplateType.ENROLLMENT_RECEIPT: {
      const safeCourse = escapeHtml(input.courseTitle || courseTerm);
      const safeAmount = escapeHtml(input.amountLabel || 'Free');
      subject = `[${brandName}] Enrollment Confirmed: ${input.courseTitle || courseTerm}`;
      heading = `You're enrolled in ${safeCourse}`;
      bodyParagraphs = [
        `Hi ${safeName},`,
        `Your enrollment for <strong>${safeCourse}</strong> has been confirmed (${safeAmount}).`,
        `Jump back into your ${escapeHtml(courseTerm.toLowerCase())} anytime from your learner dashboard.`,
      ];
      ctaLabel = input.copy['cta.continue'] || 'Open Course Player';
      ctaHref = input.courseSlug
        ? `${safeOrigin}/learn/${encodeURIComponent(input.courseSlug)}`
        : `${safeOrigin}/my-learning`;
      break;
    }
    case EmailTemplateType.CERTIFICATE_EARNED: {
      const safeCourse = escapeHtml(input.courseTitle || courseTerm);
      const safeCredential = escapeHtml(input.credentialId || 'OLMS-VERIFIED');
      subject = `[${brandName}] Congratulations! Your ${certificateTerm} is ready`;
      heading = `Your ${escapeHtml(certificateTerm)}`;
      bodyParagraphs = [
        `Congratulations ${safeName}!`,
        `You successfully completed <strong>${safeCourse}</strong> at ${safeBrand}.`,
        `Your public verification Credential ID is <strong>${safeCredential}</strong>. You can download your official PDF or share the verified credential link directly on LinkedIn.`,
      ];
      ctaLabel = 'Verify & Download Certificate';
      ctaHref = `${safeOrigin}/verify/${encodeURIComponent(input.credentialId || '')}`;
      break;
    }
    case EmailTemplateType.PASSWORD_RESET: {
      const targetUrl =
        input.resetUrl && /^https?:\/\//i.test(input.resetUrl)
          ? input.resetUrl
          : `${safeOrigin}/reset-password`;
      subject = `Reset your ${brandName} password`;
      heading = 'Password Reset Request';
      bodyParagraphs = [
        `Hi ${safeName},`,
        `We received a request to reset the password for your <strong>${safeBrand}</strong> account.`,
        `Click the button below to choose a new password. This link expires in 30 minutes and can only be used once. If you did not request a password reset, you can safely ignore this email.`,
      ];
      ctaLabel = 'Reset Password';
      ctaHref = targetUrl;
      break;
    }
    case EmailTemplateType.ACTIVE_STUDENT_QUOTA_WARNING: {
      const safeUsage = escapeHtml(input.amountLabel || '');
      const level = safeUsage.startsWith('100%') ? 'limit reached' : '80% used';
      subject = `[${brandName}] Your academy has ${level} its monthly student allowance`;
      heading = `Monthly student allowance update`;
      bodyParagraphs = [
        `Hi ${safeName},`,
        `Your academy has reached <strong>${safeUsage}</strong> of its monthly active-student allowance.`,
        `Students can continue learning. Review your plan or add more active students from the Workspace Console.`,
      ];
      ctaLabel = 'Review your plan';
      ctaHref = `${safeOrigin}/workspace`;
      break;
    }
    case EmailTemplateType.WELCOME:
    default: {
      subject = `Welcome to ${brandName}`;
      heading = `Welcome to ${safeBrand}`;
      bodyParagraphs = [
        `Hi ${safeName},`,
        `Your account at <strong>${safeBrand}</strong> is active and ready.`,
        `Explore published ${escapeHtml((input.copy['course.plural'] || 'Courses').toLowerCase())} and track every milestone in one place.`,
      ];
      ctaLabel = 'Browse Catalog';
      ctaHref = `${safeOrigin}/courses`;
      break;
    }
  }

  const rawLogoUrl = input.theme.branding.logoLightUrl;
  const resolvedLogoUrl =
    input.logoSrcOverride ||
    (rawLogoUrl
      ? rawLogoUrl.startsWith('/')
        ? `${safeOrigin}${rawLogoUrl}`
        : rawLogoUrl
      : '');
  const logoHtml = resolvedLogoUrl
    ? `<img src="${escapeHtml(resolvedLogoUrl)}" alt="${safeBrand}" style="max-height:36px;margin-bottom:8px;border-radius:6px;display:block;" />`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background:${bgHex};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${fgHex};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:${cardBgHex};border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr>
      <td style="padding:24px 28px;background:${primaryHex};color:${primaryFgHex};">
        ${logoHtml}
        <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">${safeBrand}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:${fgHex};">${heading}</h1>
        ${bodyParagraphs.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${mutedFgHex};">${p}</p>`).join('')}
        <div style="margin-top:24px;">
          <a href="${escapeHtml(ctaHref)}" style="display:inline-block;padding:12px 22px;background:${primaryHex};color:${primaryFgHex};text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">${escapeHtml(ctaLabel)}</a>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background:${bgHex};font-size:12px;color:${mutedFgHex};border-top:1px solid #e2e8f0;">
        ${escapeHtml(footerText)}
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    brandName,
    '',
    subject,
    ...bodyParagraphs.map((line) => line.replace(/<[^>]+>/g, '')),
    '',
    `${ctaLabel}: ${ctaHref}`,
    '',
    footerText,
  ].join('\n');

  return { subject, html, text };
}
