import { BadRequestException, Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import Razorpay from 'razorpay';
import {
  OrderState,
  PaymentGatewayDescriptor,
  PaymentProviderId,
} from '@openlms/types';
import { timingSafeEqualStrings } from './epay.adapter';
import {
  GatewayCheckoutResult,
  GatewayCreateCheckoutInput,
  GatewayExecutionContext,
  GatewayVerifyPaymentInput,
  GatewayWebhookEventResult,
  GatewayWebhookVerifyInput,
  PaymentGatewayAdapter,
  PaymentVerificationResult,
} from './payment-gateway.interface';

@Injectable()
export class RazorpayAdapter implements PaymentGatewayAdapter {
  readonly providerId = PaymentProviderId.RAZORPAY;

  readonly descriptor: PaymentGatewayDescriptor = {
    providerId: PaymentProviderId.RAZORPAY,
    name: 'Razorpay',
    description: 'UPI, NetBanking, Wallets, and Indian & international cards.',
    supportsWebhooks: true,
    supportsStatusQuery: true,
    defaultCurrencies: ['INR', 'USD'],
    credentialSchema: [
      {
        key: 'keyId',
        label: 'Key ID',
        type: 'text',
        required: true,
        placeholder: 'rzp_test_...',
      },
      {
        key: 'keySecret',
        label: 'Key Secret',
        type: 'secret',
        required: true,
        placeholder: '••••••••',
      },
    ],
  };

  private createClient(credentials: Record<string, string>) {
    const { keyId, keySecret } = credentials;
    if (!keyId || !keySecret) {
      throw new BadRequestException('Razorpay keyId and keySecret are required');
    }
    return new Razorpay({ key_id: keyId, key_secret: keySecret });
  }

  async createCheckout(
    input: GatewayCreateCheckoutInput,
  ): Promise<GatewayCheckoutResult> {
    const client = this.createClient(input.context.credentials);

    const rzpOrder = await client.orders.create({
      amount: input.amountMinor,
      currency: input.currency.toUpperCase(),
      receipt: input.invoiceNumber || `ord_${input.orderId.slice(-12)}`,
      notes: {
        tenantId: input.context.tenantId,
        orderId: input.orderId,
        courseId: input.courseId,
      },
    });

    return {
      providerOrderId: String(rzpOrder.id),
      initialStatus: OrderState.CREATED,
      action: {
        type: 'razorpay_modal',
        keyId: input.context.credentials.keyId,
        orderId: String(rzpOrder.id),
        amountMinor: input.amountMinor,
        currency: input.currency.toUpperCase(),
      },
    };
  }

  async verifyPayment(
    input: GatewayVerifyPaymentInput,
  ): Promise<PaymentVerificationResult> {
    const keySecret = input.context.credentials.keySecret;
    const rzpOrderId = String(
      input.payload.razorpay_order_id ?? input.providerOrderId ?? '',
    );
    const rzpPaymentId = String(input.payload.razorpay_payment_id ?? '');
    const rzpSignature = String(input.payload.razorpay_signature ?? '');

    if (!keySecret || !rzpOrderId || !rzpPaymentId || !rzpSignature) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: 'Missing Razorpay verification fields',
      };
    }

    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${rzpOrderId}|${rzpPaymentId}`)
      .digest('hex');

    if (!timingSafeEqualStrings(expected, rzpSignature)) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: 'Invalid Razorpay signature',
      };
    }

    const client = this.createClient(input.context.credentials);
    const payment = await client.payments.fetch(rzpPaymentId);
    const captured = payment.status === 'captured' || payment.status === 'authorized';

    return {
      verified: captured,
      status: captured ? OrderState.PAID : OrderState.FAILED,
      providerOrderId: rzpOrderId,
      providerPaymentId: rzpPaymentId,
      verifiedAmountMinor: Number(payment.amount ?? input.expectedAmountMinor),
      verifiedCurrency: String(payment.currency ?? input.expectedCurrency).toUpperCase(),
      failureReason: captured ? undefined : `Razorpay payment status is ${payment.status}`,
    };
  }

  async queryStatus(
    _orderId: string,
    providerOrderId: string | undefined,
    expectedAmountMinor: number,
    expectedCurrency: string,
    context: GatewayExecutionContext,
  ): Promise<PaymentVerificationResult> {
    if (!providerOrderId) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: 'Missing Razorpay order ID',
      };
    }
    const client = this.createClient(context.credentials);
    const order = await client.orders.fetch(providerOrderId);
    const isPaid = order.status === 'paid';
    return {
      verified: isPaid,
      status: isPaid ? OrderState.PAID : OrderState.CREATED,
      providerOrderId: String(order.id),
      verifiedAmountMinor: Number(order.amount_paid ?? expectedAmountMinor),
      verifiedCurrency: String(order.currency ?? expectedCurrency).toUpperCase(),
      failureReason: isPaid ? undefined : `Razorpay order status is ${order.status}`,
    };
  }

  async verifyWebhook(
    input: GatewayWebhookVerifyInput,
  ): Promise<GatewayWebhookEventResult> {
    const headerSig = input.headers['x-razorpay-signature'];
    const signature = Array.isArray(headerSig) ? headerSig[0] : headerSig;
    const webhookSecret = input.context.webhookSecret;

    if (!signature || !webhookSecret) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason: 'Missing Razorpay webhook signature or secret',
      };
    }

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(input.rawBody)
      .digest('hex');

    if (!timingSafeEqualStrings(expected, signature)) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason: 'Invalid Razorpay webhook signature',
      };
    }

    const eventName = String(input.payload.event ?? '');
    const paymentEntity = (input.payload as any)?.payload?.payment?.entity;
    const orderEntity = (input.payload as any)?.payload?.order?.entity;
    const entity = paymentEntity || orderEntity || {};
    const notes = entity.notes || {};

    const eventIdHeader = input.headers['x-razorpay-event-id'];
    const eventId =
      (Array.isArray(eventIdHeader) ? eventIdHeader[0] : eventIdHeader) ||
      `${eventName}:${entity.id || ''}`;

    const paid =
      eventName === 'payment.captured' || eventName === 'order.paid';
    const failed = eventName === 'payment.failed';

    return {
      verified: true,
      eventId,
      orderId: notes.orderId,
      providerOrderId: paymentEntity?.order_id || orderEntity?.id,
      providerPaymentId: paymentEntity?.id,
      status: paid
        ? OrderState.PAID
        : failed
          ? OrderState.FAILED
          : OrderState.CREATED,
      amountMinor:
        entity.amount !== undefined ? Number(entity.amount) : undefined,
      currency: entity.currency
        ? String(entity.currency).toUpperCase()
        : undefined,
      failureReason: failed ? entity.error_description || 'Razorpay failed' : undefined,
    };
  }

  async testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }> {
    const client = this.createClient(context.credentials);
    try {
      await client.orders.all({ count: 1 });
      return {
        ok: true,
        message: `Razorpay ${context.mode} API connection succeeded.`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Razorpay authentication failed',
      };
    }
  }
}
