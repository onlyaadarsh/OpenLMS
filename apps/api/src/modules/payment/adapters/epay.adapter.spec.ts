import {
  EpayEncoding,
  EpaySignatureAlgorithm,
  OrderState,
  PaymentEnvironment,
} from '@openlms/types';
import { EpayAdapter } from './epay.adapter';

describe('EpayAdapter (Standard ePay Hosted Protocol)', () => {
  const adapter = new EpayAdapter();

  it('creates signed POST redirect form and verifies constant-time webhook callbacks', async () => {
    const context = {
      tenantId: 'tenant-1',
      mode: PaymentEnvironment.TEST,
      credentials: {
        merchantId: 'MID_OPENLMS',
        secretKey: 'epay_test_secret_key',
      },
      protocolConfig: {
        checkoutUrlTest: 'https://sandbox.epay.example.com/checkout',
        checkoutUrlLive: 'https://pay.epay.example.com/checkout',
        signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA256,
        encoding: EpayEncoding.HEX,
        fieldMapping: {},
      },
    };

    const checkout = await adapter.createCheckout({
      orderId: 'ord-123',
      courseId: 'course-1',
      courseTitle: 'Design Leadership',
      amount: 99,
      amountMinor: 9900,
      currency: 'USD',
      invoiceNumber: 'INV-123',
      returnUrl: 'https://acme.openlms.io/courses/design-leadership',
      cancelUrl: 'https://acme.openlms.io/courses/design-leadership',
      callbackUrl: 'https://api.openlms.io/api/v1/webhooks/payments/t1/epay',
      context,
    });

    expect(checkout.action.type).toBe('redirect_form');
    if (checkout.action.type === 'redirect_form') {
      expect(checkout.action.checkoutUrl).toBe(
        'https://sandbox.epay.example.com/checkout',
      );
      expect(checkout.action.fields.merchantId).toBe('MID_OPENLMS');
      expect(checkout.action.fields.returnUrl).toContain('orderId=ord-123');
      expect(checkout.action.fields.signature).toMatch(/^[a-f0-9]{64}$/);
    }

    const callbackFields: Record<string, unknown> = {
      merchantId: 'MID_OPENLMS',
      orderId: 'ord-123',
      amount: '99.00',
      currency: 'USD',
      status: 'PAID',
      transactionId: 'EPAY_TX_777',
    };
    callbackFields.signature = adapter.computeSignature(
      callbackFields,
      'epay_test_secret_key',
      context.protocolConfig,
    );

    const verified = await adapter.verifyWebhook({
      rawBody: Buffer.from(JSON.stringify(callbackFields)),
      payload: callbackFields,
      headers: {},
      context,
    });

    expect(verified.verified).toBe(true);
    expect(verified.status).toBe(OrderState.PAID);
    expect(verified.orderId).toBe('ord-123');
    expect(verified.amountMinor).toBe(9900);

    const tampered = await adapter.verifyWebhook({
      rawBody: Buffer.from(JSON.stringify({ ...callbackFields, amount: '1.00' })),
      payload: { ...callbackFields, amount: '1.00' },
      headers: {},
      context,
    });

    expect(tampered.verified).toBe(false);
    expect(tampered.status).toBe(OrderState.FAILED);
  });

  it('supports HMAC-SHA512 + base64 and server-to-server status inquiry', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        orderId: 'ord-456',
        status: 'COMPLETED',
        amount: 49.5,
        currency: 'EUR',
        transactionId: 'TX-456',
      }),
    });
    const originalFetch = global.fetch;
    global.fetch = fetchMock as any;

    try {
      const verification = await adapter.verifyPayment({
        orderId: 'ord-456',
        providerOrderId: 'ord-456',
        expectedAmount: 49.5,
        expectedAmountMinor: 4950,
        expectedCurrency: 'EUR',
        payload: {},
        context: {
          tenantId: 't1',
          mode: PaymentEnvironment.LIVE,
          credentials: { merchantId: 'MID', secretKey: 'sec-512' },
          protocolConfig: {
            checkoutUrlLive: 'https://pay.epay.example.com/checkout',
            statusQueryUrl: 'https://pay.epay.example.com/api/status',
            signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA512,
            encoding: EpayEncoding.BASE64,
            fieldMapping: {},
          },
        },
      });

      expect(verification.verified).toBe(true);
      expect(verification.status).toBe(OrderState.PAID);
      expect(verification.verifiedAmountMinor).toBe(4950);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
