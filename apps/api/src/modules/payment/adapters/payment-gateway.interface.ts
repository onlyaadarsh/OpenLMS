import type {
  EpayProtocolConfig,
  OrderState,
  PaymentEnvironment,
  PaymentGatewayDescriptor,
} from '@openlms/types';

export interface GatewayExecutionContext {
  tenantId: string;
  mode: PaymentEnvironment;
  credentials: Record<string, string>;
  webhookSecret?: string;
  protocolConfig?: EpayProtocolConfig;
}

export interface GatewayCreateCheckoutInput {
  orderId: string;
  courseId: string;
  courseTitle: string;
  amount: number;
  amountMinor: number;
  currency: string;
  invoiceNumber: string;
  customerEmail?: string;
  returnUrl: string;
  cancelUrl: string;
  callbackUrl: string;
  context: GatewayExecutionContext;
}

export type GatewayCheckoutAction =
  | {
      type: 'redirect_form';
      checkoutUrl: string;
      method: 'POST';
      fields: Record<string, string>;
    }
  | {
      type: 'redirect_url';
      checkoutUrl: string;
    }
  | {
      type: 'razorpay_modal';
      keyId: string;
      orderId: string;
      amountMinor: number;
      currency: string;
    }
  | {
      type: 'cashfree_modal';
      paymentSessionId: string;
      orderId: string;
      environment: 'sandbox' | 'production';
      returnUrl: string;
    }
  | {
      type: 'manual_instructions';
      instructions: string;
      invoiceNumber: string;
    };

export interface GatewayCheckoutResult {
  providerOrderId: string;
  initialStatus?: OrderState;
  action: GatewayCheckoutAction;
}

export interface GatewayVerifyPaymentInput {
  orderId: string;
  providerOrderId?: string;
  expectedAmount: number;
  expectedAmountMinor: number;
  expectedCurrency: string;
  payload: Record<string, unknown>;
  context: GatewayExecutionContext;
}

export interface PaymentVerificationResult {
  verified: boolean;
  status: OrderState;
  providerOrderId?: string;
  providerPaymentId?: string;
  verifiedAmount?: number;
  verifiedAmountMinor?: number;
  verifiedCurrency?: string;
  failureReason?: string;
}

export interface GatewayWebhookVerifyInput {
  rawBody: Buffer;
  payload: Record<string, unknown>;
  headers: Record<string, string | string[] | undefined>;
  context: GatewayExecutionContext;
}

export interface GatewayWebhookEventResult {
  verified: boolean;
  eventId: string;
  orderId?: string;
  providerOrderId?: string;
  providerPaymentId?: string;
  status: OrderState;
  amount?: number;
  amountMinor?: number;
  currency?: string;
  failureReason?: string;
}

export interface PaymentGatewayAdapter {
  readonly providerId: string;
  readonly descriptor: PaymentGatewayDescriptor;
  createCheckout(input: GatewayCreateCheckoutInput): Promise<GatewayCheckoutResult>;
  verifyPayment(input: GatewayVerifyPaymentInput): Promise<PaymentVerificationResult>;
  verifyWebhook(input: GatewayWebhookVerifyInput): Promise<GatewayWebhookEventResult>;
  queryStatus?(
    orderId: string,
    providerOrderId: string | undefined,
    expectedAmountMinor: number,
    expectedCurrency: string,
    context: GatewayExecutionContext,
  ): Promise<PaymentVerificationResult>;
  testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }>;
}
