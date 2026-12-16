import { BadRequestException, Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  OrderState,
  PaymentEnvironment,
  PaymentGatewayDescriptor,
  PaymentProviderId,
} from '@openlms/types';
import { fromMinorUnits, toMinorUnits } from '../security/currency-utils';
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

const CASHFREE_API_VERSION = '2025-01-01';

interface CashfreeOrderResponse {
  cf_order_id?: string | number;
  order_id?: string;
  payment_session_id?: string;
  order_status?: string;
  order_amount?: number | string;
  order_currency?: string;
  message?: string;
  code?: string;
}

interface CashfreePaymentItem {
  cf_payment_id?: string | number;
  payment_status?: string;
  payment_amount?: number | string;
  payment_currency?: string;
  payment_message?: string;
}

@Injectable()
export class CashfreeAdapter implements PaymentGatewayAdapter {
  readonly providerId = PaymentProviderId.CASHFREE;

  readonly descriptor: PaymentGatewayDescriptor = {
    providerId: PaymentProviderId.CASHFREE,
    name: 'Cashfree Payments',
    description:
      'UPI, NetBanking, Wallets, Cards, and EMI via Cashfree Payment Gateway API.',
    supportsWebhooks: true,
    supportsStatusQuery: true,
    defaultCurrencies: ['INR', 'USD', 'EUR', 'GBP'],
    credentialSchema: [
      {
        key: 'clientId',
        label: 'Client ID (App ID)',
        type: 'text',
        required: true,
        placeholder: 'TEST...',
      },
      {
        key: 'clientSecret',
        label: 'Client Secret',
        type: 'secret',
        required: true,
        placeholder: 'cfsk_...',
      },
      {
        key: 'customerPhoneFallback',
        label: 'Default Customer Phone (Optional)',
        type: 'text',
        required: false,
        placeholder: '9999999999',
        description:
          'Fallback 10-digit phone sent to Cashfree when learner profile has no phone number.',
      },
    ],
  };

  private getBaseUrl(mode: PaymentEnvironment): string {
    return mode === PaymentEnvironment.LIVE
      ? 'https://api.cashfree.com/pg'
      : 'https://sandbox.cashfree.com/pg';
  }

  private getHeaders(credentials: Record<string, string>): Record<string, string> {
    const clientId = (credentials.clientId || '').trim();
    const clientSecret = (credentials.clientSecret || '').trim();
    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        'Cashfree clientId and clientSecret are required',
      );
    }

    return {
      'Content-Type': 'application/json',
      'x-api-version': CASHFREE_API_VERSION,
      'x-client-id': clientId,
      'x-client-secret': clientSecret,
    };
  }

  private sanitizeOrderId(rawOrderId: string): string {
    const sanitized = rawOrderId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50);
    return sanitized.length >= 3 ? sanitized : `ord_${sanitized}`;
  }

  private buildCustomerId(customerEmail: string | undefined, orderId: string): string {
    const raw = customerEmail || `learner_${orderId}`;
    const sanitized = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
    return sanitized || `learner_${orderId.slice(-12)}`;
  }

  private buildReturnUrl(rawReturnUrl: string, orderId: string): string {
    const url = new URL(rawReturnUrl);
    url.searchParams.set('orderId', orderId);
    url.searchParams.set('provider', this.providerId);
    url.searchParams.set('cf_order_id', '{order_id}');
    return url.toString().replace(/%7Border_id%7D/gi, '{order_id}');
  }

  private readHeader(
    headers: Record<string, string | string[] | undefined>,
    name: string,
  ): string | undefined {
    const direct = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(direct)) {
      return direct[0];
    }
    if (typeof direct === 'string') {
      return direct;
    }
    const target = name.toLowerCase();
    for (const [key, val] of Object.entries(headers)) {
      if (key.toLowerCase() === target) {
        return Array.isArray(val) ? val[0] : val;
      }
    }
    return undefined;
  }

  async createCheckout(
    input: GatewayCreateCheckoutInput,
  ): Promise<GatewayCheckoutResult> {
    const headers = this.getHeaders(input.context.credentials);
    const cfOrderId = this.sanitizeOrderId(input.orderId);
    const currency = input.currency.toUpperCase();
    const orderAmount = fromMinorUnits(input.amountMinor, currency);
    const returnUrl = this.buildReturnUrl(input.returnUrl, input.orderId);
    const customerPhone =
      (input.context.credentials.customerPhoneFallback || '').trim() ||
      '9999999999';

    const orderMeta: Record<string, string> = {
      return_url: returnUrl,
    };
    if (input.callbackUrl.startsWith('https://')) {
      orderMeta.notify_url = input.callbackUrl;
    }

    const res = await fetch(`${this.getBaseUrl(input.context.mode)}/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        order_id: cfOrderId,
        order_amount: orderAmount,
        order_currency: currency,
        customer_details: {
          customer_id: this.buildCustomerId(input.customerEmail, input.orderId),
          customer_email: input.customerEmail,
          customer_phone: customerPhone,
        },
        order_meta: orderMeta,
        order_note: input.courseTitle.slice(0, 200),
        order_tags: {
          tenantId: input.context.tenantId,
          orderId: input.orderId,
          courseId: input.courseId,
        },
      }),
    });

    const data = (await res.json().catch(() => ({}))) as CashfreeOrderResponse;
    if (!res.ok) {
      throw new BadRequestException(
        data.message || `Cashfree order creation failed (HTTP ${res.status})`,
      );
    }

    if (!data.payment_session_id) {
      throw new BadRequestException(
        'Cashfree order response did not include payment_session_id',
      );
    }

    return {
      providerOrderId: String(data.order_id || cfOrderId),
      initialStatus: OrderState.CREATED,
      action: {
        type: 'cashfree_modal',
        paymentSessionId: String(data.payment_session_id),
        orderId: String(data.order_id || cfOrderId),
        environment:
          input.context.mode === PaymentEnvironment.LIVE
            ? 'production'
            : 'sandbox',
        returnUrl,
      },
    };
  }

  private async fetchSuccessfulPayment(
    baseUrl: string,
    headers: Record<string, string>,
    cfOrderId: string,
  ): Promise<CashfreePaymentItem | undefined> {
    try {
      const res = await fetch(
        `${baseUrl}/orders/${encodeURIComponent(cfOrderId)}/payments`,
        { headers },
      );
      if (!res.ok) {
        return undefined;
      }
      const list = (await res.json().catch(() => [])) as CashfreePaymentItem[];
      if (!Array.isArray(list)) {
        return undefined;
      }
      return list.find(
        (item) => String(item.payment_status ?? '').toUpperCase() === 'SUCCESS',
      );
    } catch {
      return undefined;
    }
  }

  async queryStatus(
    orderId: string,
    providerOrderId: string | undefined,
    _expectedAmountMinor: number,
    expectedCurrency: string,
    context: GatewayExecutionContext,
  ): Promise<PaymentVerificationResult> {
    const headers = this.getHeaders(context.credentials);
    const lookupOrderId = this.sanitizeOrderId(providerOrderId || orderId);
    const baseUrl = this.getBaseUrl(context.mode);

    const res = await fetch(
      `${baseUrl}/orders/${encodeURIComponent(lookupOrderId)}`,
      { headers },
    );

    const order = (await res.json().catch(() => ({}))) as CashfreeOrderResponse;
    if (!res.ok) {
      return {
        verified: false,
        status: OrderState.FAILED,
        providerOrderId: lookupOrderId,
        failureReason:
          order.message || `Cashfree status lookup failed (HTTP ${res.status})`,
      };
    }

    const orderStatus = String(order.order_status ?? '').toUpperCase();
    const resolvedOrderId = String(order.order_id || lookupOrderId);

    if (orderStatus === 'PAID') {
      const payment = await this.fetchSuccessfulPayment(
        baseUrl,
        headers,
        resolvedOrderId,
      );
      const verifiedCurrency = String(
        payment?.payment_currency || order.order_currency || expectedCurrency,
      ).toUpperCase();
      const rawAmount = payment?.payment_amount ?? order.order_amount;
      const verifiedAmount =
        rawAmount !== undefined ? Number(rawAmount) : undefined;
      const verifiedAmountMinor =
        verifiedAmount !== undefined && Number.isFinite(verifiedAmount)
          ? toMinorUnits(verifiedAmount, verifiedCurrency)
          : undefined;

      return {
        verified: true,
        status: OrderState.PAID,
        providerOrderId: resolvedOrderId,
        providerPaymentId:
          payment?.cf_payment_id !== undefined
            ? String(payment.cf_payment_id)
            : order.cf_order_id !== undefined
              ? String(order.cf_order_id)
              : undefined,
        verifiedAmount,
        verifiedAmountMinor,
        verifiedCurrency,
      };
    }

    if (
      orderStatus === 'EXPIRED' ||
      orderStatus === 'TERMINATED' ||
      orderStatus === 'TERMINATION_REQUESTED'
    ) {
      return {
        verified: false,
        status: OrderState.FAILED,
        providerOrderId: resolvedOrderId,
        failureReason: `Cashfree order status is ${orderStatus}`,
      };
    }

    return {
      verified: false,
      status: OrderState.CREATED,
      providerOrderId: resolvedOrderId,
      failureReason: `Cashfree order status is ${orderStatus || 'ACTIVE'}`,
    };
  }

  async verifyPayment(
    input: GatewayVerifyPaymentInput,
  ): Promise<PaymentVerificationResult> {
    const rawPayloadOrderId =
      input.payload.cf_order_id ?? input.payload.order_id ?? '';
    const candidate =
      rawPayloadOrderId && String(rawPayloadOrderId) !== '{order_id}'
        ? String(rawPayloadOrderId)
        : input.providerOrderId || input.orderId;

    return this.queryStatus(
      input.orderId,
      candidate,
      input.expectedAmountMinor,
      input.expectedCurrency,
      input.context,
    );
  }

  async verifyWebhook(
    input: GatewayWebhookVerifyInput,
  ): Promise<GatewayWebhookEventResult> {
    const signature = this.readHeader(input.headers, 'x-webhook-signature');
    const timestamp = this.readHeader(input.headers, 'x-webhook-timestamp');
    const secret =
      (input.context.webhookSecret || '').trim() ||
      (input.context.credentials.clientSecret || '').trim();

    if (!signature || !timestamp || !secret) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason:
          'Missing Cashfree webhook signature, timestamp, or secret',
      };
    }

    const signedPayload = `${timestamp}${input.rawBody.toString('utf8')}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(signedPayload)
      .digest('base64');

    if (!timingSafeEqualStrings(expectedSignature, signature)) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason: 'Invalid Cashfree webhook signature',
      };
    }

    const payload = input.payload as Record<string, any>;
    const eventType = String(payload.type ?? '');
    const data = (payload.data as Record<string, any>) || {};
    const orderData = (data.order as Record<string, any>) || {};
    const paymentData = (data.payment as Record<string, any>) || {};
    const orderTags = (orderData.order_tags as Record<string, unknown>) || {};

    const providerOrderId = orderData.order_id
      ? String(orderData.order_id)
      : undefined;
    const orderId = orderTags.orderId
      ? String(orderTags.orderId)
      : providerOrderId;
    const providerPaymentId =
      paymentData.cf_payment_id !== undefined
        ? String(paymentData.cf_payment_id)
        : undefined;

    const eventId = providerPaymentId
      ? `${eventType}:${providerPaymentId}`
      : `${eventType}:${providerOrderId || ''}:${String(payload.event_time ?? timestamp)}`;

    const rawCurrency =
      paymentData.payment_currency || orderData.order_currency;
    const currency = rawCurrency ? String(rawCurrency).toUpperCase() : undefined;
    const rawAmount = paymentData.payment_amount ?? orderData.order_amount;
    const amount = rawAmount !== undefined ? Number(rawAmount) : undefined;
    const amountMinor =
      amount !== undefined && Number.isFinite(amount) && currency
        ? toMinorUnits(amount, currency)
        : undefined;

    const paymentStatus = String(
      paymentData.payment_status ?? '',
    ).toUpperCase();

    if (
      eventType === 'PAYMENT_SUCCESS_WEBHOOK' &&
      paymentStatus === 'SUCCESS'
    ) {
      return {
        verified: true,
        eventId,
        orderId,
        providerOrderId,
        providerPaymentId,
        status: OrderState.PAID,
        amount,
        amountMinor,
        currency,
      };
    }

    if (
      eventType === 'PAYMENT_FAILED_WEBHOOK' ||
      eventType === 'PAYMENT_USER_DROPPED_WEBHOOK' ||
      paymentStatus === 'FAILED'
    ) {
      return {
        verified: true,
        eventId,
        orderId,
        providerOrderId,
        providerPaymentId,
        status: OrderState.FAILED,
        amount,
        amountMinor,
        currency,
        failureReason: paymentData.payment_message
          ? String(paymentData.payment_message)
          : eventType || 'Cashfree payment failed',
      };
    }

    return {
      verified: true,
      eventId,
      orderId,
      providerOrderId,
      providerPaymentId,
      status: OrderState.CREATED,
      amount,
      amountMinor,
      currency,
    };
  }

  async testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }> {
    try {
      const headers = this.getHeaders(context.credentials);
      const res = await fetch(
        `${this.getBaseUrl(context.mode)}/orders/__openlms_auth_probe__`,
        { headers },
      );

      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message: `Cashfree ${context.mode} authentication failed (HTTP ${res.status}).`,
        };
      }

      if (res.ok || res.status === 404) {
        return {
          ok: true,
          message: `Cashfree ${context.mode} credentials verified.`,
        };
      }

      const data = (await res.json().catch(() => ({}))) as CashfreeOrderResponse;
      return {
        ok: false,
        message:
          data.message || `Cashfree connection check failed (HTTP ${res.status}).`,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Cashfree authentication check failed',
      };
    }
  }
}
