import { z } from 'zod';
import { CertificateTemplateSchema } from './theme';

export enum EmailTemplateType {
  WELCOME = 'welcome',
  ENROLLMENT_RECEIPT = 'enrollment_receipt',
  CERTIFICATE_EARNED = 'certificate_earned',
  PASSWORD_RESET = 'password_reset',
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
