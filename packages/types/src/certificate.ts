import { z } from 'zod';
import { CertificateTemplateSchema } from './theme';

export enum EmailTemplateType {
  WELCOME = 'welcome',
  ENROLLMENT_RECEIPT = 'enrollment_receipt',
  CERTIFICATE_EARNED = 'certificate_earned',
  PASSWORD_RESET = 'password_reset',
  ACTIVE_STUDENT_QUOTA_WARNING = 'active_student_quota_warning',
}

export const IssueCertificateInputSchema = z.object({
  courseId: z.string().min(1),
  userId: z.string().min(1).optional(),
  recipientName: z.string().trim().min(1).max(120).optional(),
});

export const RevokeCertificateInputSchema = z.object({
  reason: z.string().trim().min(2).max(240),
});

export const PreviewEmailInputSchema = z.object({
  type: z.enum(EmailTemplateType),
  recipientName: z.string().trim().max(120).default('Ada Lovelace'),
  courseTitle: z
    .string()
    .trim()
    .max(160)
    .default('Executive Systems Design'),
  amountLabel: z.string().trim().max(40).default('$99.00'),
  credentialId: z.string().trim().max(60).default('OLMS-DEMO-2026'),
});

export const SendTestEmailInputSchema = PreviewEmailInputSchema.extend({
  toEmail: z.string().email().optional(),
});

export const TenantSmtpConfigInputSchema = z.object({
  enabled: z.boolean().default(true),
  smtpHost: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'SMTP host is required')
    .max(255)
    .regex(
      /^[a-z0-9.-]+$/,
      'Enter a valid SMTP hostname without protocol or port',
    ),
  smtpPort: z.coerce.number().int().min(1).max(65535).default(587),
  smtpSecure: z.boolean().default(false),
  smtpUsername: z
    .string()
    .trim()
    .min(1, 'SMTP username is required')
    .max(255),
  smtpPassword: z.string().max(500).optional(),
  fromName: z.string().trim().min(1, 'Sender name is required').max(120),
  fromEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid sender email address'),
  replyToEmail: z
    .union([z.literal(''), z.string().trim().toLowerCase().email()])
    .optional(),
});

export const VerifyTenantSmtpInputSchema = z.object({
  toEmail: z
    .union([z.literal(''), z.string().trim().toLowerCase().email()])
    .optional(),
});

export const PublicContactInquirySchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  phone: z.string().trim().max(40).optional(),
  topic: z.string().trim().max(80).optional(),
  message: z.string().trim().min(10).max(3000),
});

export const CertificateDetailSchema = z.object({
  id: z.string(),
  tenantId: z.string(),
  courseId: z.string(),
  userId: z.string(),
  enrollmentId: z.string(),
  credentialId: z.string(),
  recipientName: z.string(),
  courseTitle: z.string(),
  issuedAt: z.string(),
  revoked: z.boolean(),
  revokedReason: z.string().optional(),
  templateSnapshot: CertificateTemplateSchema,
});

export const PublicCertificateVerificationSchema = z.object({
  credentialId: z.string(),
  recipientName: z.string(),
  courseTitle: z.string(),
  academyName: z.string(),
  academySlug: z.string(),
  academyLogoUrl: z.string().optional(),
  issuedAt: z.string(),
  revoked: z.boolean(),
  revokedReason: z.string().optional(),
  verifyUrl: z.string(),
  qrSvg: z.string().optional(),
  templateSnapshot: CertificateTemplateSchema,
});

export type IssueCertificateInput = z.infer<typeof IssueCertificateInputSchema>;
export type RevokeCertificateInput = z.infer<typeof RevokeCertificateInputSchema>;
export type PreviewEmailInput = z.infer<typeof PreviewEmailInputSchema>;
export type SendTestEmailInput = z.infer<typeof SendTestEmailInputSchema>;
export type CertificateDetail = z.infer<typeof CertificateDetailSchema>;
export type PublicCertificateVerification = z.infer<
  typeof PublicCertificateVerificationSchema
>;
export type TenantSmtpConfigInput = z.infer<typeof TenantSmtpConfigInputSchema>;
export type VerifyTenantSmtpInput = z.infer<typeof VerifyTenantSmtpInputSchema>;
export type PublicContactInquiryInput = z.infer<
  typeof PublicContactInquirySchema
>;

export interface TenantSmtpConfigSummary {
  configured: boolean;
  enabled: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string;
  hasPassword: boolean;
  passwordPreview?: string;
  fromName: string;
  fromEmail: string;
  replyToEmail?: string;
  lastVerifiedAt?: string;
  lastTestStatus?: 'verified' | 'failed';
  lastTestError?: string;
  platformFallbackActive: boolean;
}
