import { BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  OrderState,
  PaymentEnvironment,
  PaymentProviderId,
} from '@openlms/types';
import { CashfreeAdapter } from './cashfree.adapter';
import { EpayAdapter } from './epay.adapter';
import { ManualAdapter } from './manual.adapter';
import { PayPalAdapter } from './paypal.adapter';
import { PaymentGatewayRegistry } from './payment-gateway.registry';
import { RazorpayAdapter } from './razorpay.adapter';
import { StripeAdapter } from './stripe.adapter';
import type { GatewayExecutionContext } from './payment-gateway.interface';

describe('CashfreeAdapter', () => {
  const adapter = new CashfreeAdapter();
  const originalFetch = global.fetch;

  const sandboxContext: GatewayExecutionContext = {
    tenantId: 'tenant-1',
    mode: PaymentEnvironment.TEST,
    credentials: {
      clientId: 'TEST_CLIENT_ID',
      clientSecret: 'cfsk_test_secret_123',
    },
  };

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('registers Cashfree in PaymentGatewayRegistry descriptors', () => {
    const registry = new PaymentGatewayRegistry(
      new EpayAdapter(),
      new RazorpayAdapter(),
      new StripeAdapter(),
      new PayPalAdapter(),
      new ManualAdapter(),
      adapter,
    );

    expect(registry.getAdapter(PaymentProviderId.CASHFREE)).toBe(adapter);
    const descriptor = registry
      .listDescriptors()
      .find((d) => d.providerId === PaymentProviderId.CASHFREE);
    expect(descriptor).toBeDefined();
    expect(descriptor?.supportsWebhooks).toBe(true);
    expect(descriptor?.supportsStatusQuery).toBe(true);
    expect(descriptor?.defaultCurrencies).toContain('INR');
  });

  it('creates sandbox order via Cashfree PG API and returns cashfree_modal action', async () => {
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://sandbox.cashfree.com/pg/orders');
      expect(init?.method).toBe('POST');
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-client-id']).toBe('TEST_CLIENT_ID');
      expect(headers['x-client-secret']).toBe('cfsk_test_secret_123');
      expect(headers['x-api-version']).toBe('2025-01-01');

      const body = JSON.parse(String(init?.body));
      expect(body.order_id).toBe('ord_12345');
      expect(body.order_amount).toBe(499);
      expect(body.order_currency).toBe('INR');
      expect(body.customer_details.customer_phone).toBe('9999999999');
      expect(body.order_meta.return_url).toContain('orderId=ord_12345');
      expect(body.order_meta.return_url).toContain('provider=cashfree');
      expect(body.order_meta.return_url).toContain('cf_order_id={order_id}');
      expect(body.order_meta.notify_url).toBe(
        'https://api.example.com/api/v1/webhooks/payments/tenant-1/cashfree',
      );

      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 998877,
          order_id: 'ord_12345',
          payment_session_id: 'session_cf_xyz',
          order_status: 'ACTIVE',
        }),
      } as unknown as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await adapter.createCheckout({
      orderId: 'ord_12345',
      courseId: 'course-1',
      courseTitle: 'AI Systems',
      amount: 499,
      amountMinor: 49900,
      currency: 'INR',
      invoiceNumber: 'INV-1001',
      customerEmail: 'learner@example.com',
      returnUrl: 'https://academy.example.com/courses/ai-systems',
      cancelUrl: 'https://academy.example.com/courses/ai-systems',
      callbackUrl:
        'https://api.example.com/api/v1/webhooks/payments/tenant-1/cashfree',
      context: sandboxContext,
    });

    expect(result.providerOrderId).toBe('ord_12345');
    expect(result.initialStatus).toBe(OrderState.CREATED);
    expect(result.action).toEqual({
      type: 'cashfree_modal',
      paymentSessionId: 'session_cf_xyz',
      orderId: 'ord_12345',
      environment: 'sandbox',
      returnUrl:
        'https://academy.example.com/courses/ai-systems?orderId=ord_12345&provider=cashfree&cf_order_id={order_id}',
    });
  });

  it('omits non-HTTPS notify_url in order_meta and rejects missing credentials', async () => {
    await expect(
      adapter.createCheckout({
        orderId: 'ord_1',
        courseId: 'c1',
        courseTitle: 'Course',
        amount: 10,
        amountMinor: 1000,
        currency: 'USD',
        invoiceNumber: 'INV-1',
        returnUrl: 'http://localhost:3000/courses/c1',
        cancelUrl: 'http://localhost:3000/courses/c1',
        callbackUrl: 'http://localhost:4000/api/v1/webhooks/payments/t1/cashfree',
        context: {
          tenantId: 't1',
          mode: PaymentEnvironment.TEST,
          credentials: {},
        },
      }),
    ).rejects.toThrow(BadRequestException);

    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.order_meta.notify_url).toBeUndefined();
      return {
        ok: true,
        status: 200,
        json: async () => ({
          order_id: 'ord_1',
          payment_session_id: 'session_local',
        }),
      } as unknown as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await adapter.createCheckout({
      orderId: 'ord_1',
      courseId: 'c1',
      courseTitle: 'Course',
      amount: 10,
      amountMinor: 1000,
      currency: 'USD',
      invoiceNumber: 'INV-1',
      returnUrl: 'http://localhost:3000/courses/c1',
      cancelUrl: 'http://localhost:3000/courses/c1',
      callbackUrl: 'http://localhost:4000/api/v1/webhooks/payments/t1/cashfree',
      context: sandboxContext,
    });

    expect(result.action.type).toBe('cashfree_modal');
  });

  it('verifies PAID order and attaches Cashfree payment ID and minor amount', async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (url.endsWith('/orders/ord_12345/payments')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            {
              cf_payment_id: '5114930339041',
              payment_status: 'SUCCESS',
              payment_amount: 499,
              payment_currency: 'INR',
            },
          ],
        } as unknown as Response;
      }

      expect(url).toBe('https://api.cashfree.com/pg/orders/ord_12345');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 998877,
          order_id: 'ord_12345',
          order_status: 'PAID',
          order_amount: 499,
          order_currency: 'INR',
        }),
      } as unknown as Response;
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const verified = await adapter.verifyPayment({
      orderId: 'ord_12345',
      providerOrderId: 'ord_12345',
      expectedAmount: 499,
      expectedAmountMinor: 49900,
      expectedCurrency: 'INR',
      payload: { cf_order_id: 'ord_12345' },
      context: {
        ...sandboxContext,
        mode: PaymentEnvironment.LIVE,
      },
    });

    expect(verified).toEqual({
      verified: true,
      status: OrderState.PAID,
      providerOrderId: 'ord_12345',
      providerPaymentId: '5114930339041',
      verifiedAmount: 499,
      verifiedAmountMinor: 49900,
      verifiedCurrency: 'INR',
    });
  });

  it('keeps ACTIVE orders retryable and marks EXPIRED orders failed', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          order_id: 'ord_active',
          order_status: 'ACTIVE',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          order_id: 'ord_expired',
          order_status: 'EXPIRED',
        }),
      }) as unknown as typeof fetch;

    const active = await adapter.verifyPayment({
      orderId: 'ord_active',
      expectedAmount: 100,
      expectedAmountMinor: 10000,
      expectedCurrency: 'INR',
      payload: {},
      context: sandboxContext,
    });
    expect(active.verified).toBe(false);
    expect(active.status).toBe(OrderState.CREATED);

    const expired = await adapter.verifyPayment({
      orderId: 'ord_expired',
      expectedAmount: 100,
      expectedAmountMinor: 10000,
      expectedCurrency: 'INR',
      payload: {},
      context: sandboxContext,
    });
    expect(expired.verified).toBe(false);
    expect(expired.status).toBe(OrderState.FAILED);
  });

  it('verifies Cashfree webhook HMAC-SHA256 rawBody signatures and parses events', async () => {
    const timestamp = '1797415000000';
    const payload = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      event_time: '2026-12-16T10:15:00+05:30',
      data: {
        order: {
          order_id: 'ord_cf_1',
          order_amount: 199.5,
          order_currency: 'INR',
          order_tags: {
            orderId: 'internal_ord_1',
          },
        },
        payment: {
          cf_payment_id: 'cf_pay_9001',
          payment_status: 'SUCCESS',
          payment_amount: 199.5,
          payment_currency: 'INR',
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    const validSig = crypto
      .createHmac('sha256', sandboxContext.credentials.clientSecret)
      .update(`${timestamp}${rawBody.toString('utf8')}`)
      .digest('base64');

    const event = await adapter.verifyWebhook({
      rawBody,
      payload,
      headers: {
        'x-webhook-signature': validSig,
        'x-webhook-timestamp': timestamp,
      },
      context: sandboxContext,
    });

    expect(event).toEqual({
      verified: true,
      eventId: 'PAYMENT_SUCCESS_WEBHOOK:cf_pay_9001',
      orderId: 'internal_ord_1',
      providerOrderId: 'ord_cf_1',
      providerPaymentId: 'cf_pay_9001',
      status: OrderState.PAID,
      amount: 199.5,
      amountMinor: 19950,
      currency: 'INR',
    });

    const invalid = await adapter.verifyWebhook({
      rawBody: Buffer.from(JSON.stringify({ ...payload, tampered: true })),
      payload,
      headers: {
        'x-webhook-signature': validSig,
        'x-webhook-timestamp': timestamp,
      },
      context: sandboxContext,
    });
    expect(invalid.verified).toBe(false);
    expect(invalid.status).toBe(OrderState.FAILED);
  });

  it('tests Cashfree credentials against /orders probe endpoint', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ message: 'Order does not exist' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ message: 'authentication Failed' }),
      }) as unknown as typeof fetch;

    const okResult = await adapter.testConnection(sandboxContext);
    expect(okResult.ok).toBe(true);

    const badResult = await adapter.testConnection(sandboxContext);
    expect(badResult.ok).toBe(false);
  });
});
