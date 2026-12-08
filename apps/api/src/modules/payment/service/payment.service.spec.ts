import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  CouponDiscountType,
  CourseAccessType,
  CoursePublishStatus,
  EpayEncoding,
  EpaySignatureAlgorithm,
  OrderState,
  PaymentEnvironment,
  PaymentProviderId,
  PaymentRoutingMode,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { EpayAdapter } from '../adapters/epay.adapter';
import { ManualAdapter } from '../adapters/manual.adapter';
import { PayPalAdapter } from '../adapters/paypal.adapter';
import { PaymentGatewayRegistry } from '../adapters/payment-gateway.registry';
import { RazorpayAdapter } from '../adapters/razorpay.adapter';
import { StripeAdapter } from '../adapters/stripe.adapter';
import { CredentialEncryptionService } from '../security/credential-encryption.service';
import { PaymentCheckoutService } from './payment-checkout.service';
import { PaymentConfigService } from './payment-config.service';

describe('Multi-Gateway PaymentConfigService & PaymentCheckoutService', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();
  const courseId = new Types.ObjectId().toHexString();

  let cacheService: CacheService;
  let cryptoService: CredentialEncryptionService;
  let registry: PaymentGatewayRegistry;
  let epayAdapter: EpayAdapter;

  beforeEach(async () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = 'unit-test-encryption-secret-32b';
    cacheService = new CacheService();
    await cacheService.onModuleInit();
    cryptoService = new CredentialEncryptionService();
    epayAdapter = new EpayAdapter();
    registry = new PaymentGatewayRegistry(
      epayAdapter,
      new RazorpayAdapter(),
      new StripeAdapter(),
      new PayPalAdapter(),
      new ManualAdapter(),
    );
  });

  it('encrypts secrets, masks them for admin UI, and routes gateways by currency', async () => {
    let storedDoc: any = null;
    const repoMock: any = {
      findConfigByTenant: jest.fn(async () => storedDoc),
      upsertConfig: jest.fn(async (_tId: string, payload: any) => {
        storedDoc = payload;
        return storedDoc;
      }),
    };

    const configService = new PaymentConfigService(
      repoMock,
      registry,
      cryptoService,
      cacheService,
    );

    const saved = await configService.upsertConfig(tenantId, {
      routingMode: PaymentRoutingMode.CURRENCY_ROUTE,
      defaultCurrency: 'USD',
      checkoutSettings: {
        collectBillingAddress: false,
        collectTaxId: false,
        invoicePrefix: 'INV',
        taxRatePercent: 10,
      },
      gateways: [
        {
          provider: PaymentProviderId.EPAY,
          displayLabel: 'Local Bank ePay',
          enabled: true,
          mode: PaymentEnvironment.TEST,
          priority: 1,
          supportedCurrencies: ['USD', 'EUR'],
          credentialsTest: {
            merchantId: 'MID_99',
            secretKey: 'super_secret_epay_9988',
          },
          protocolConfig: {
            checkoutUrlTest: 'https://sandbox.epay.example.com/pay',
            signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA256,
            encoding: EpayEncoding.HEX,
            fieldMapping: {},
          },
        },
        {
          provider: PaymentProviderId.MANUAL,
          displayLabel: 'Wire Transfer',
          enabled: true,
          mode: PaymentEnvironment.TEST,
          priority: 2,
          supportedCurrencies: ['INR'],
          credentialsTest: { instructions: 'Wire to ACCT-1' },
        },
      ],
    });

    expect(saved.gateways[0].maskedCredentialsTest).toEqual({
      merchantId: 'MID_99',
      secretKey: '••••9988',
    });
    expect(storedDoc.gateways[0].encrypted_credentials_test).not.toContain(
      '9988',
    );

    // Updating label while sending masked value preserves saved secret
    const resaved = await configService.upsertConfig(tenantId, {
      routingMode: PaymentRoutingMode.CURRENCY_ROUTE,
      defaultCurrency: 'USD',
      checkoutSettings: saved.checkoutSettings,
      gateways: [
        {
          provider: PaymentProviderId.EPAY,
          displayLabel: 'Updated ePay',
          enabled: true,
          mode: PaymentEnvironment.TEST,
          priority: 1,
          supportedCurrencies: ['USD'],
          credentialsTest: {
            merchantId: 'MID_99',
            secretKey: '••••9988',
          },
          protocolConfig: saved.gateways[0].protocolConfig,
        },
      ],
    });
    expect(resaved.gateways[0].maskedCredentialsTest.secretKey).toBe(
      '••••9988',
    );

    const usdOptions = await configService.getPublicCheckoutOptions(
      tenantId,
      'USD',
    );
    expect(usdOptions.recommendedProvider).toBe(PaymentProviderId.EPAY);
  });

  it('enforces coupon tax math, webhook idempotency, and amount verification', async () => {
    const orderId = new Types.ObjectId().toHexString();
    const orderDoc: any = {
      _id: new Types.ObjectId(orderId),
      tenant_id: new Types.ObjectId(tenantId),
      user_id: new Types.ObjectId(userId),
      course_id: new Types.ObjectId(courseId),
      provider: PaymentProviderId.EPAY,
      environment: PaymentEnvironment.TEST,
      amount: 88,
      amount_minor: 8800,
      currency: 'USD',
      status: OrderState.CREATED,
      coupon_code: 'SAVE20',
    };

    const storedConfig = {
      tenant_id: new Types.ObjectId(tenantId),
      routing_mode: PaymentRoutingMode.LEARNER_CHOICE,
      default_currency: 'USD',
      checkout_settings: {
        collectBillingAddress: false,
        collectTaxId: false,
        invoicePrefix: 'INV',
        taxRatePercent: 10,
      },
      gateways: [
        {
          provider: PaymentProviderId.EPAY,
          display_label: 'ePay',
          enabled: true,
          mode: PaymentEnvironment.TEST,
          priority: 0,
          supported_currencies: ['USD'],
          protocol_config: {
            checkoutUrlTest: 'https://sandbox.epay.example.com/pay',
            signatureAlgorithm: EpaySignatureAlgorithm.HMAC_SHA256,
            encoding: EpayEncoding.HEX,
            fieldMapping: {},
          },
          encrypted_credentials_test: cryptoService.encryptRecord({
            merchantId: 'MID_1',
            secretKey: 'epay_webhook_secret',
          }),
        },
      ],
    };

    let createdOrderPayload: any = null;
    let markedPaid = false;

    const repoMock: any = {
      findConfigByTenant: jest.fn(async () => storedConfig),
      findCouponByCode: jest.fn(async (_tId: string, code: string) =>
        code === 'SAVE20'
          ? {
              code: 'SAVE20',
              active: true,
              discount_type: CouponDiscountType.PERCENT,
              discount_value: 20,
              used_count: 0,
              applicable_course_ids: [],
            }
          : null,
      ),
      createOrder: jest.fn(async (payload: any) => {
        createdOrderPayload = payload;
        return { ...payload, _id: new Types.ObjectId(orderId) };
      }),
      saveOrder: jest.fn(async (doc: any) => doc),
      findOrderByIdInTenant: jest.fn(async () => ({ ...orderDoc })),
      findOrderByIdempotencyEvent: jest.fn(async () =>
        markedPaid ? orderDoc : null,
      ),
      markOrderPaidAtomically: jest.fn(async (_tId: string, _oId: string) => {
        if (markedPaid) return null;
        markedPaid = true;
        return { ...orderDoc, status: OrderState.PAID };
      }),
      incrementCouponUsage: jest.fn(async () => ({})),
    };

    const courseRepoMock: any = {
      findByIdLean: jest.fn(async () => ({
        _id: new Types.ObjectId(courseId),
        slug: 'ai-systems',
        title: 'AI Systems',
        status: CoursePublishStatus.PUBLISHED,
        access_type: CourseAccessType.PAID,
        price: 100,
        currency: 'USD',
      })),
    };

    const enrollmentServiceMock: any = {
      enrollUserByAdmin: jest.fn(async () => ({ _id: 'enr-1' })),
    };

    const configService = new PaymentConfigService(
      repoMock,
      registry,
      cryptoService,
      cacheService,
    );

    const checkoutService = new PaymentCheckoutService(
      repoMock,
      configService,
      registry,
      courseRepoMock,
      enrollmentServiceMock,
      cacheService,
    );

    // 100 USD - 20% = 80 USD + 10% tax = 88 USD
    const session = await checkoutService.createCheckout(
      tenantId,
      userId,
      'learner@example.com',
      {
        courseId,
        provider: PaymentProviderId.EPAY,
        currency: 'USD',
        couponCode: 'save20',
      },
      {
        siteOrigin: 'https://acme.openlms.io',
        apiOrigin: 'https://api.openlms.io',
      },
    );

    expect(createdOrderPayload.amount).toBe(88);
    expect(createdOrderPayload.amount_minor).toBe(8800);
    expect(session.breakdown).toEqual({
      subtotal: 100,
      discount: 20,
      tax: 8,
      total: 88,
    });
    expect(session.action.type).toBe('redirect_form');

    // Tampered underpayment signature must throw UnauthorizedException
    await expect(
      checkoutService.handleWebhook(
        tenantId,
        PaymentProviderId.EPAY,
        Buffer.from('{}'),
        {
          merchantId: 'MID_1',
          orderId,
          amount: '10.00',
          currency: 'USD',
          status: 'PAID',
          signature: 'invalid',
        },
        {},
      ),
    ).rejects.toThrow(UnauthorizedException);

    // Signed underpayment must reject amount mismatch
    const underpayPayload: Record<string, unknown> = {
      merchantId: 'MID_1',
      orderId,
      amount: '10.00',
      currency: 'USD',
      status: 'PAID',
      transactionId: 'TX_UNDERPAY',
    };
    underpayPayload.signature = epayAdapter.computeSignature(
      underpayPayload,
      'epay_webhook_secret',
      storedConfig.gateways[0].protocol_config as any,
    );

    await expect(
      checkoutService.handleWebhook(
        tenantId,
        PaymentProviderId.EPAY,
        Buffer.from(JSON.stringify(underpayPayload)),
        underpayPayload,
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    // Valid full-amount callback enrolls user once
    const validPayload: Record<string, unknown> = {
      merchantId: 'MID_1',
      orderId,
      amount: '88.00',
      currency: 'USD',
      status: 'PAID',
      transactionId: 'TX_FULL_1',
    };
    validPayload.signature = epayAdapter.computeSignature(
      validPayload,
      'epay_webhook_secret',
      storedConfig.gateways[0].protocol_config as any,
    );

    const firstWebhook = await checkoutService.handleWebhook(
      tenantId,
      PaymentProviderId.EPAY,
      Buffer.from(JSON.stringify(validPayload)),
      validPayload,
      {},
    );
    expect(firstWebhook.status).toBe(OrderState.PAID);
    expect(enrollmentServiceMock.enrollUserByAdmin).toHaveBeenCalledTimes(1);

    // Duplicate retry must deduplicate and NOT double-enroll
    const duplicateWebhook = await checkoutService.handleWebhook(
      tenantId,
      PaymentProviderId.EPAY,
      Buffer.from(JSON.stringify(validPayload)),
      validPayload,
      {},
    );
    expect(duplicateWebhook).toEqual({ received: true, deduplicated: true });
    expect(enrollmentServiceMock.enrollUserByAdmin).toHaveBeenCalledTimes(1);
  });
});
