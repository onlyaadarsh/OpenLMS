import { z } from 'zod';

export enum PaymentProviderId {
  EPAY = 'epay',
  RAZORPAY = 'razorpay',
  STRIPE = 'stripe',
  PAYPAL = 'paypal',
  CASHFREE = 'cashfree',
  MANUAL = 'manual',
}

export enum PaymentEnvironment {
  TEST = 'test',
  LIVE = 'live',
}

export enum PaymentRoutingMode {
  LEARNER_CHOICE = 'learner_choice',
  CURRENCY_ROUTE = 'currency_route',
  PRIORITY_FALLBACK = 'priority_fallback',
}

export enum OrderState {
  CREATED = 'created',
  PENDING_APPROVAL = 'pending_approval',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded',
}

export enum EpaySignatureAlgorithm {
  HMAC_SHA256 = 'HMAC-SHA256',
  HMAC_SHA512 = 'HMAC-SHA512',
  SHA256 = 'SHA-256',
  SHA1 = 'SHA-1',
}

export enum EpayEncoding {
  HEX = 'hex',
  BASE64 = 'base64',
}

export enum CouponDiscountType {
  PERCENT = 'percent',
  FIXED = 'fixed',
}

export const EpayProtocolConfigSchema = z
  .object({
    checkoutUrlTest: z.string().url().optional(),
    checkoutUrlLive: z.string().url().optional(),
    statusQueryUrl: z.string().url().optional(),
    signatureAlgorithm: z
      .enum(EpaySignatureAlgorithm)
      .default(EpaySignatureAlgorithm.HMAC_SHA256),
    encoding: z.enum(EpayEncoding).default(EpayEncoding.HEX),
    fieldMapping: z.record(z.string(), z.string()).default({}),
  })
  .refine(
    (cfg) => Boolean(cfg.checkoutUrlTest || cfg.checkoutUrlLive),
    'Provide at least one ePay checkout URL (test or live)',
  );

export const CheckoutSettingsSchema = z.object({
  collectBillingAddress: z.boolean().default(false),
  collectTaxId: z.boolean().default(false),
  customConsentText: z.string().trim().max(400).optional(),
  invoicePrefix: z.string().trim().max(20).default('INV'),
  taxRatePercent: z.number().min(0).max(50).default(0),
});

export const GatewayCredentialFieldSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['text', 'secret', 'url', 'select']).default('text'),
  required: z.boolean().default(false),
  placeholder: z.string().optional(),
  description: z.string().optional(),
  options: z.array(z.string()).optional(),
});

export const PaymentGatewayDescriptorSchema = z.object({
  providerId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  supportsWebhooks: z.boolean(),
  supportsStatusQuery: z.boolean(),
  defaultCurrencies: z.array(z.string().length(3)),
  credentialSchema: z.array(GatewayCredentialFieldSchema),
});

export const PaymentGatewayEntrySchema = z.object({
  provider: z.string().trim().min(1).max(40),
  displayLabel: z.string().trim().min(1).max(60),
  enabled: z.boolean().default(false),
  mode: z.enum(PaymentEnvironment).default(PaymentEnvironment.TEST),
  priority: z.number().int().min(0).default(0),
  supportedCurrencies: z.array(z.string().trim().toUpperCase().length(3)).default(['USD']),
  protocolConfig: EpayProtocolConfigSchema.optional(),
});

export const UpdatePaymentGatewayEntrySchema = PaymentGatewayEntrySchema.extend({
  credentialsTest: z.record(z.string(), z.string()).optional(),
  credentialsLive: z.record(z.string(), z.string()).optional(),
  webhookSecret: z.string().optional(),
  clearCredentialsTest: z.boolean().optional(),
  clearCredentialsLive: z.boolean().optional(),
  clearWebhookSecret: z.boolean().optional(),
});

export const PaymentGatewayConfigSchema = z.object({
  tenantId: z.string().optional(),
  routingMode: z.enum(PaymentRoutingMode).default(PaymentRoutingMode.LEARNER_CHOICE),
  defaultCurrency: z.string().trim().toUpperCase().length(3).default('USD'),
  checkoutSettings: CheckoutSettingsSchema,
  gateways: z.array(PaymentGatewayEntrySchema).default([]),
});

export const UpdatePaymentGatewayConfigSchema = z.object({
  routingMode: z.enum(PaymentRoutingMode).default(PaymentRoutingMode.LEARNER_CHOICE),
  defaultCurrency: z.string().trim().toUpperCase().length(3).default('USD'),
  checkoutSettings: CheckoutSettingsSchema,
  gateways: z.array(UpdatePaymentGatewayEntrySchema).default([]),
});

export const CreateCheckoutInputSchema = z.object({
  courseId: z.string().min(1),
  provider: z.string().trim().optional(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
  couponCode: z.string().trim().max(40).optional(),
  returnUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
  billingDetails: z
    .object({
      companyName: z.string().trim().max(120).optional(),
      taxId: z.string().trim().max(60).optional(),
      addressLine1: z.string().trim().max(200).optional(),
      country: z.string().trim().max(60).optional(),
    })
    .optional(),
});

export const VerifyPaymentInputSchema = z.object({
  orderId: z.string().min(1),
  provider: z.string().trim().optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
});

export const CreateCouponInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,32}$/, 'Coupon code must be 3-32 uppercase chars/digits/-/_'),
  discountType: z.enum(CouponDiscountType),
  discountValue: z.number().positive(),
  currency: z.string().trim().toUpperCase().length(3).optional(),
  maxUses: z.number().int().positive().optional(),
  expiresAt: z.string().datetime().optional(),
  applicableCourseIds: z.array(z.string().min(1)).default([]),
  active: z.boolean().default(true),
});

export const TestGatewayInputSchema = z.object({
  provider: z.string().trim().min(1),
  mode: z.enum(PaymentEnvironment).default(PaymentEnvironment.TEST),
});

export const ManualOrderResolutionSchema = z.object({
  status: z.enum(['paid', 'failed']),
  note: z.string().trim().max(300).optional(),
});

export type EpayProtocolConfig = z.infer<typeof EpayProtocolConfigSchema>;
export type CheckoutSettings = z.infer<typeof CheckoutSettingsSchema>;
export type GatewayCredentialField = z.infer<typeof GatewayCredentialFieldSchema>;
export type PaymentGatewayDescriptor = z.infer<typeof PaymentGatewayDescriptorSchema>;
export type PaymentGatewayEntry = z.infer<typeof PaymentGatewayEntrySchema>;
export type UpdatePaymentGatewayEntry = z.infer<typeof UpdatePaymentGatewayEntrySchema>;
export type PaymentGatewayConfig = z.infer<typeof PaymentGatewayConfigSchema>;
export type UpdatePaymentGatewayConfigInput = z.infer<
  typeof UpdatePaymentGatewayConfigSchema
>;
export type CreateCheckoutInput = z.infer<typeof CreateCheckoutInputSchema>;
export type VerifyPaymentInput = z.infer<typeof VerifyPaymentInputSchema>;
export type CreateCouponInput = z.infer<typeof CreateCouponInputSchema>;
export type TestGatewayInput = z.infer<typeof TestGatewayInputSchema>;
export type ManualOrderResolutionInput = z.infer<typeof ManualOrderResolutionSchema>;
