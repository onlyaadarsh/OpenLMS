import { BadRequestException, Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  EpayEncoding,
  EpayProtocolConfig,
  EpaySignatureAlgorithm,
  OrderState,
  PaymentEnvironment,
  PaymentGatewayDescriptor,
  PaymentProviderId,
} from '@openlms/types';
import { toMinorUnits } from '../security/currency-utils';
import { assertSafeGatewayUrl } from '../security/ssrf-guard';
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

interface EpayResolvedFieldMap {
  merchantIdField: string;
  orderIdField: string;
  amountField: string;
  currencyField: string;
  returnUrlField: string;
  cancelUrlField: string;
  callbackUrlField: string;
  signatureField: string;
  statusField: string;
  transactionIdField: string;
  successValues: Set<string>;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

@Injectable()
export class EpayAdapter implements PaymentGatewayAdapter {
  readonly providerId = PaymentProviderId.EPAY;

  readonly descriptor: PaymentGatewayDescriptor = {
    providerId: PaymentProviderId.EPAY,
    name: 'ePay (Standard Protocol)',
    description:
      'Configurable standard hosted ePay checkout, HMAC/SHA signed callbacks, and status inquiry.',
    supportsWebhooks: true,
    supportsStatusQuery: true,
    defaultCurrencies: ['USD', 'EUR', 'NPR', 'INR'],
    credentialSchema: [
      {
        key: 'merchantId',
        label: 'Merchant / Client ID',
        type: 'text',
        required: true,
        placeholder: 'EPAY_MERCHANT_001',
      },
      {
        key: 'secretKey',
        label: 'Signing Secret Key',
        type: 'secret',
        required: true,
        placeholder: 'sk_epay_...',
      },
      {
        key: 'terminalId',
        label: 'Terminal / Product Code (Optional)',
        type: 'text',
        required: false,
        placeholder: 'TERM_01',
      },
    ],
  };

  private resolveFieldMap(protocol?: EpayProtocolConfig): EpayResolvedFieldMap {
    const map = protocol?.fieldMapping ?? {};
    const successRaw =
      map.successValues || 'PAID,SUCCESS,COMPLETED,CAPTURED,00,200';
    return {
      merchantIdField: map.merchantIdField || 'merchantId',
      orderIdField: map.orderIdField || 'orderId',
      amountField: map.amountField || 'amount',
      currencyField: map.currencyField || 'currency',
      returnUrlField: map.returnUrlField || 'returnUrl',
      cancelUrlField: map.cancelUrlField || 'cancelUrl',
      callbackUrlField: map.callbackUrlField || 'callbackUrl',
      signatureField: map.signatureField || 'signature',
      statusField: map.statusField || 'status',
      transactionIdField: map.transactionIdField || 'transactionId',
      successValues: new Set(
        successRaw
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean),
      ),
    };
  }

  private resolveCheckoutUrl(context: GatewayExecutionContext): URL {
    const protocol = context.protocolConfig;
    if (!protocol) {
      throw new BadRequestException('ePay protocolConfig is required');
    }
    const rawUrl =
      context.mode === PaymentEnvironment.LIVE
        ? protocol.checkoutUrlLive || protocol.checkoutUrlTest
        : protocol.checkoutUrlTest || protocol.checkoutUrlLive;

    if (!rawUrl) {
      throw new BadRequestException(
        `ePay checkout URL is missing for ${context.mode} mode`,
      );
    }

    return assertSafeGatewayUrl(rawUrl);
  }

  computeSignature(
    fields: Record<string, unknown>,
    secret: string,
    protocol?: EpayProtocolConfig,
    excludeField = 'signature',
  ): string {
    const canonical = Object.keys(fields)
      .filter(
        (key) =>
          key !== excludeField &&
          fields[key] !== undefined &&
          fields[key] !== null &&
          fields[key] !== '',
      )
      .sort()
      .map((key) => `${key}=${String(fields[key])}`)
      .join('&');

    const algorithm =
      protocol?.signatureAlgorithm || EpaySignatureAlgorithm.HMAC_SHA256;
    const encoding: 'hex' | 'base64' =
      protocol?.encoding === EpayEncoding.BASE64 ? 'base64' : 'hex';

    switch (algorithm) {
      case EpaySignatureAlgorithm.HMAC_SHA512:
        return crypto
          .createHmac('sha512', secret)
          .update(canonical)
          .digest(encoding);
      case EpaySignatureAlgorithm.SHA256:
        return crypto
          .createHash('sha256')
          .update(`${canonical}&secret=${secret}`)
          .digest(encoding);
      case EpaySignatureAlgorithm.SHA1:
        return crypto
          .createHash('sha1')
          .update(`${canonical}&secret=${secret}`)
          .digest(encoding);
      case EpaySignatureAlgorithm.HMAC_SHA256:
      default:
        return crypto
          .createHmac('sha256', secret)
          .update(canonical)
          .digest(encoding);
    }
  }

  private verifyPayloadSignature(
    payload: Record<string, unknown>,
    context: GatewayExecutionContext,
    fieldsMap: EpayResolvedFieldMap,
  ): boolean {
    const incomingSignature = String(
      payload[fieldsMap.signatureField] ?? '',
    ).trim();
    const secret = context.webhookSecret || context.credentials.secretKey;
    if (!incomingSignature || !secret) {
      return false;
    }

    const expected = this.computeSignature(
      payload,
      secret,
      context.protocolConfig,
      fieldsMap.signatureField,
    );

    if (
      context.protocolConfig?.encoding !== EpayEncoding.BASE64 &&
      timingSafeEqualStrings(expected.toLowerCase(), incomingSignature.toLowerCase())
    ) {
      return true;
    }

    return timingSafeEqualStrings(expected, incomingSignature);
  }

  async createCheckout(
    input: GatewayCreateCheckoutInput,
  ): Promise<GatewayCheckoutResult> {
    const { merchantId, secretKey, terminalId } = input.context.credentials;
    if (!merchantId || !secretKey) {
      throw new BadRequestException(
        'ePay merchantId and secretKey are required in gateway credentials',
      );
    }

    const checkoutUrl = this.resolveCheckoutUrl(input.context);
    const fieldsMap = this.resolveFieldMap(input.context.protocolConfig);

    const returnUrl = new URL(input.returnUrl);
    returnUrl.searchParams.set('orderId', input.orderId);
    returnUrl.searchParams.set('provider', this.providerId);

    const fields: Record<string, string> = {
      [fieldsMap.merchantIdField]: merchantId,
      [fieldsMap.orderIdField]: input.orderId,
      [fieldsMap.amountField]: input.amount.toFixed(2),
      [fieldsMap.currencyField]: input.currency.toUpperCase(),
      [fieldsMap.returnUrlField]: returnUrl.toString(),
      [fieldsMap.cancelUrlField]: input.cancelUrl,
      [fieldsMap.callbackUrlField]: input.callbackUrl,
      invoiceNumber: input.invoiceNumber,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };

    if (terminalId) {
      fields.terminalId = terminalId;
    }

    fields[fieldsMap.signatureField] = this.computeSignature(
      fields,
      secretKey,
      input.context.protocolConfig,
      fieldsMap.signatureField,
    );

    return {
      providerOrderId: input.orderId,
      initialStatus: OrderState.CREATED,
      action: {
        type: 'redirect_form',
        checkoutUrl: checkoutUrl.toString(),
        method: 'POST',
        fields,
      },
    };
  }

  async verifyPayment(
    input: GatewayVerifyPaymentInput,
  ): Promise<PaymentVerificationResult> {
    if (input.context.protocolConfig?.statusQueryUrl) {
      return this.queryStatus(
        input.orderId,
        input.providerOrderId,
        input.expectedAmountMinor,
        input.expectedCurrency,
        input.context,
      );
    }

    const fieldsMap = this.resolveFieldMap(input.context.protocolConfig);
    if (!this.verifyPayloadSignature(input.payload, input.context, fieldsMap)) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: 'Invalid ePay return signature',
      };
    }

    const rawStatus = String(input.payload[fieldsMap.statusField] ?? '')
      .trim()
      .toUpperCase();
    const isPaid = fieldsMap.successValues.has(rawStatus);
    const paidAmount = Number(input.payload[fieldsMap.amountField] ?? input.expectedAmount);
    const paidCurrency = String(
      input.payload[fieldsMap.currencyField] ?? input.expectedCurrency,
    ).toUpperCase();

    return {
      verified: isPaid,
      status: isPaid ? OrderState.PAID : OrderState.FAILED,
      providerOrderId: String(
        input.payload[fieldsMap.orderIdField] ?? input.providerOrderId ?? input.orderId,
      ),
      providerPaymentId: String(
        input.payload[fieldsMap.transactionIdField] ?? `epay_${input.orderId}`,
      ),
      verifiedAmount: paidAmount,
      verifiedAmountMinor: toMinorUnits(paidAmount, paidCurrency),
      verifiedCurrency: paidCurrency,
      failureReason: isPaid ? undefined : `ePay returned status ${rawStatus || 'UNKNOWN'}`,
    };
  }

  async verifyWebhook(
    input: GatewayWebhookVerifyInput,
  ): Promise<GatewayWebhookEventResult> {
    const fieldsMap = this.resolveFieldMap(input.context.protocolConfig);
    const payload = input.payload;
    const valid = this.verifyPayloadSignature(payload, input.context, fieldsMap);

    const orderId = String(payload[fieldsMap.orderIdField] ?? '').trim();
    const providerPaymentId = String(
      payload[fieldsMap.transactionIdField] ?? `epay_cb_${orderId}`,
    ).trim();
    const rawStatus = String(payload[fieldsMap.statusField] ?? '')
      .trim()
      .toUpperCase();
    const isPaid = valid && fieldsMap.successValues.has(rawStatus);

    const amountVal = payload[fieldsMap.amountField];
    const currencyVal = payload[fieldsMap.currencyField];
    const currency = currencyVal ? String(currencyVal).toUpperCase() : undefined;
    const amount = amountVal !== undefined ? Number(amountVal) : undefined;
    const amountMinor =
      amount !== undefined && currency ? toMinorUnits(amount, currency) : undefined;

    return {
      verified: valid,
      eventId: `${orderId}:${providerPaymentId}:${rawStatus}`,
      orderId: orderId || undefined,
      providerOrderId: orderId || undefined,
      providerPaymentId: providerPaymentId || undefined,
      status: !valid
        ? OrderState.FAILED
        : isPaid
          ? OrderState.PAID
          : OrderState.FAILED,
      amount,
      amountMinor,
      currency,
      failureReason: valid ? undefined : 'ePay webhook signature verification failed',
    };
  }

  async queryStatus(
    orderId: string,
    providerOrderId: string | undefined,
    expectedAmountMinor: number,
    expectedCurrency: string,
    context: GatewayExecutionContext,
  ): Promise<PaymentVerificationResult> {
    const statusQueryUrl = context.protocolConfig?.statusQueryUrl;
    if (!statusQueryUrl) {
      throw new BadRequestException('ePay statusQueryUrl is not configured');
    }
    const { merchantId, secretKey } = context.credentials;
    if (!merchantId || !secretKey) {
      throw new BadRequestException('ePay credentials missing');
    }

    const url = assertSafeGatewayUrl(statusQueryUrl);
    const fieldsMap = this.resolveFieldMap(context.protocolConfig);

    const queryPayload: Record<string, string> = {
      [fieldsMap.merchantIdField]: merchantId,
      [fieldsMap.orderIdField]: providerOrderId || orderId,
    };
    queryPayload[fieldsMap.signatureField] = this.computeSignature(
      queryPayload,
      secretKey,
      context.protocolConfig,
      fieldsMap.signatureField,
    );

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(queryPayload),
    });

    if (!response.ok) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: `ePay status inquiry returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const rawStatus = String(data[fieldsMap.statusField] ?? '')
      .trim()
      .toUpperCase();
    const isPaid = fieldsMap.successValues.has(rawStatus);
    const currency = String(
      data[fieldsMap.currencyField] ?? expectedCurrency,
    ).toUpperCase();
    const amountRaw = data[fieldsMap.amountField];
    const amountMinor =
      amountRaw !== undefined
        ? toMinorUnits(Number(amountRaw), currency)
        : expectedAmountMinor;

    return {
      verified: isPaid,
      status: isPaid ? OrderState.PAID : OrderState.FAILED,
      providerOrderId: providerOrderId || orderId,
      providerPaymentId: String(
        data[fieldsMap.transactionIdField] ?? `epay_inq_${orderId}`,
      ),
      verifiedAmountMinor: amountMinor,
      verifiedCurrency: currency,
      failureReason: isPaid ? undefined : `ePay status inquiry reported ${rawStatus || 'UNPAID'}`,
    };
  }

  async testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }> {
    const { merchantId, secretKey } = context.credentials;
    if (!merchantId || !secretKey) {
      return {
        ok: false,
        message: 'Merchant ID and Signing Secret Key are required.',
      };
    }

    const checkoutUrl = this.resolveCheckoutUrl(context);
    if (context.protocolConfig?.statusQueryUrl) {
      assertSafeGatewayUrl(context.protocolConfig.statusQueryUrl);
    }

    return {
      ok: true,
      message: `ePay ${context.mode} endpoint verified (${checkoutUrl.origin}).`,
    };
  }
}
