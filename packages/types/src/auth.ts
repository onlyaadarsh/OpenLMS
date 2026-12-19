import { z } from 'zod';
import { TenantRole, Permission } from './rbac';

export enum Status {
  CREATED = 'created',
  FAILED = 'failed',
}

export enum UserType {
  STUDENT = 'student',
  FREE = 'free',
  PRO = 'pro',
}

export enum AccountType {
  PREMIUM = 'premium',
  FREE = 'free',
}

export enum BadgeType {
  BIGENER = 'bigener',
  INTERMEDIATED = 'intermediated',
  PRO = 'pro',
}

export enum AuthProvider {
  GOOGLE = 'google',
  GITHUB = 'github',
  LOCAL = 'local',
}

export enum MembershipStatus {
  ACTIVE = 'active',
  INVITED = 'invited',
  SUSPENDED = 'suspended',
}

export interface BaseUser {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  password?: string;
}

export interface GoogleUser extends BaseUser {
  provider: AuthProvider;
  providerId: string;
  profilePicture: string;
  accessToken?: string;
  refreshToken?: string;
  emailVerified: boolean;
  verified: boolean;
}

export interface TenantMembershipSummary {
  id: string;
  tenantId: string;
  userId: string;
  roles: TenantRole[];
  status: MembershipStatus;
  joinedAt: string;
}

export interface AuthenticatedActor {
  userId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  profilePictureUrl?: string;
  mobileNumber?: string;
  isSuperAdmin: boolean;
  tenantId?: string;
  roles: TenantRole[];
  permissions: Permission[];
}

export const UpdateProfileInputSchema = z.object({
  firstName: z.string().trim().min(2, 'First name must be at least 2 characters').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  mobileNumber: z.string().trim().max(30).optional().or(z.literal('')),
  profilePictureUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .or(z.literal('')),
});

export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

export const ForgotPasswordInputSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(120),
});

export const ResetPasswordConfirmSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token').max(256),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(64, 'Password must be at most 64 characters'),
});

export const TenantGoogleAuthConfigInputSchema = z.object({
  enabled: z.boolean().default(true),
  clientId: z
    .string()
    .trim()
    .min(10, 'Google Client ID is required')
    .max(255),
  clientSecret: z.string().max(500).optional(),
  allowSignUp: z.boolean().default(true),
});

export type TenantGoogleAuthConfigInput = z.infer<
  typeof TenantGoogleAuthConfigInputSchema
>;

export interface TenantGoogleAuthConfigView {
  configured: boolean;
  enabled: boolean;
  clientId: string;
  hasClientSecret: boolean;
  clientSecretPreview?: string;
  allowSignUp: boolean;
  callbackUrls: string[];
  javascriptOrigins: string[];
}

export interface TenantAuthConfigSummary {
  google: TenantGoogleAuthConfigView;
}

export interface PublicTenantAuthProvidersResponse {
  google: {
    enabled: boolean;
    allowSignUp: boolean;
  };
}

export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInputSchema>;
export type ResetPasswordConfirmInput = z.infer<
  typeof ResetPasswordConfirmSchema
>;
