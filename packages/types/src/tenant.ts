import { z } from 'zod';

export enum TenantAccountType {
  INDIVIDUAL = 'individual',
  ORGANIZATION = 'organization',
}

export enum TenantPlan {
  FREE = 'free',
  PRO = 'pro',
  ENTERPRISE = 'enterprise',
}

export enum TenantStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  TRIAL = 'trial',
}

export enum DomainType {
  SUBDOMAIN = 'subdomain',
  CUSTOM = 'custom',
}

export enum SslStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  FAILED = 'failed',
}

export const TenantSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Slug must contain lowercase letters, numbers, or hyphens');

export const TenantSettingsSchema = z.object({
  allowSelfSignup: z.boolean().default(true),
  enableAi: z.boolean().default(false),
  defaultCurrency: z.string().trim().toUpperCase().length(3).default('USD'),
  defaultLocale: z.string().trim().min(2).max(10).default('en'),
  supportedLocales: z.array(z.string().trim().min(2).max(10)).default(['en']),
});

export const CreateTenantSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: TenantSlugSchema,
  accountType: z.enum(TenantAccountType).default(TenantAccountType.INDIVIDUAL),
  settings: TenantSettingsSchema.partial().optional(),
});

export const UpdateTenantSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  accountType: z.enum(TenantAccountType).optional(),
  settings: TenantSettingsSchema.partial().optional(),
});

export const AddCustomDomainSchema = z.object({
  host: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/, 'Invalid domain host'),
  isPrimary: z.boolean().default(false),
});

export type TenantSettings = z.infer<typeof TenantSettingsSchema>;
export type CreateTenantInput = z.infer<typeof CreateTenantSchema>;
export type UpdateTenantInput = z.infer<typeof UpdateTenantSchema>;
export type AddCustomDomainInput = z.infer<typeof AddCustomDomainSchema>;

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  accountType: TenantAccountType;
  plan: TenantPlan;
  status: TenantStatus;
  activeThemeId?: string;
  settings: TenantSettings;
  createdAt?: string;
  updatedAt?: string;
}

export interface TenantDomainSummary {
  id: string;
  tenantId: string;
  host: string;
  type: DomainType;
  isPrimary: boolean;
  dnsVerified: boolean;
  verificationToken?: string;
  sslStatus: SslStatus;
}

export interface ResolvedTenantContext {
  tenantId: string;
  slug: string;
  name: string;
  host: string;
  status: TenantStatus;
  settings: TenantSettings;
}
