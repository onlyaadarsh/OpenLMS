import { BadRequestException, Injectable } from '@nestjs/common';
import {
  OrderState,
  PaymentEnvironment,
  PaymentGatewayDescriptor,
  PaymentProviderId,
} from '@openlms/types';
import { toMinorUnits } from '../security/currency-utils';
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
export class PayPalAdapter implements PaymentGatewayAdapter {
  readonly providerId = PaymentProviderId.PAYPAL;

  readonly descriptor: PaymentGatewayDescriptor = {
    providerId: PaymentProviderId.PAYPAL,
    name: 'PayPal',
    description: 'PayPal Checkout and PayPal Credit via REST Orders v2 API.',
    supportsWebhooks: true,
    supportsStatusQuery: true,
    defaultCurrencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD'],
    credentialSchema: [
      {
        key: 'clientId',
        label: 'Client ID',
        type: 'text',
        required: true,
        placeholder: 'PayPal REST Client ID',
      },
      {
        key: 'clientSecret',
        label: 'Client Secret',
        type: 'secret',
        required: true,
        placeholder: '••••••••',
      },
      {
        key: 'webhookId',
        label: 'Webhook ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'WH-...',
      },
    ],
  };

  private getBaseUrl(mode: PaymentEnvironment): string {
    return mode === PaymentEnvironment.LIVE
      ? 'https://api-m.paypal.com'
      : 'https://api-m.sandbox.paypal.com';
  }

  private async getAccessToken(context: GatewayExecutionContext): Promise<string> {
    const { clientId, clientSecret } = context.credentials;
    if (!clientId || !clientSecret) {
      throw new BadRequestException('PayPal clientId and clientSecret are required');
    }

    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await fetch(`${this.getBaseUrl(context.mode)}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    if (!res.ok) {
      throw new BadRequestException(`PayPal OAuth failed with HTTP ${res.status}`);
    }

    const data = (await res.json()) as { access_token?: string };
    if (!data.access_token) {
      throw new BadRequestException('PayPal OAuth response missing access_token');
    }
    return data.access_token;
  }

  async createCheckout(
    input: GatewayCreateCheckoutInput,
  ): Promise<GatewayCheckoutResult> {
    const token = await this.getAccessToken(input.context);

    const returnUrl = new URL(input.returnUrl);
    returnUrl.searchParams.set('orderId', input.orderId);
    returnUrl.searchParams.set('provider', this.providerId);

    const res = await fetch(
      `${this.getBaseUrl(input.context.mode)}/v2/checkout/orders`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: input.orderId,
              custom_id: input.orderId,
              description: input.courseTitle,
              amount: {
                currency_code: input.currency.toUpperCase(),
                value: input.amount.toFixed(2),
              },
            },
          ],
          application_context: {
            return_url: returnUrl.toString(),
            cancel_url: input.cancelUrl,
          },
        }),
      },
    );

    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !data.id) {
      throw new BadRequestException(
        data.message || 'Unable to create PayPal order',
      );
    }

    const approveLink = Array.isArray(data.links)
      ? data.links.find((l: any) => l.rel === 'approve')?.href
      : undefined;

    if (!approveLink) {
      throw new BadRequestException('PayPal order response missing approve link');
    }

    return {
      providerOrderId: String(data.id),
      initialStatus: OrderState.CREATED,
      action: {
        type: 'redirect_url',
        checkoutUrl: approveLink,
      },
    };
  }

  async verifyPayment(
    input: GatewayVerifyPaymentInput,
  ): Promise<PaymentVerificationResult> {
    const paypalOrderId = String(
      input.payload.token ?? input.providerOrderId ?? '',
    );
    if (!paypalOrderId) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: 'Missing PayPal order token',
      };
    }

    const token = await this.getAccessToken(input.context);
    const captureRes = await fetch(
      `${this.getBaseUrl(input.context.mode)}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const captureData = (await captureRes.json().catch(() => ({}))) as any;
    const status = String(captureData.status ?? '').toUpperCase();
    const isCompleted = status === 'COMPLETED';
    const captureUnit = captureData?.purchase_units?.[0]?.payments?.captures?.[0];
    const paidValue = Number(captureUnit?.amount?.value ?? input.expectedAmount);
    const paidCurrency = String(
      captureUnit?.amount?.currency_code ?? input.expectedCurrency,
    ).toUpperCase();

    return {
      verified: isCompleted,
      status: isCompleted ? OrderState.PAID : OrderState.FAILED,
      providerOrderId: paypalOrderId,
      providerPaymentId: captureUnit?.id,
      verifiedAmount: paidValue,
      verifiedAmountMinor: toMinorUnits(paidValue, paidCurrency),
      verifiedCurrency: paidCurrency,
      failureReason: isCompleted ? undefined : `PayPal order status is ${status || 'FAILED'}`,
    };
  }

  async verifyWebhook(
    input: GatewayWebhookVerifyInput,
  ): Promise<GatewayWebhookEventResult> {
    const webhookId = input.context.credentials.webhookId || input.context.webhookSecret;
    const headers = input.headers;
    const transmissionId = headers['paypal-transmission-id'];
    const transmissionSig = headers['paypal-transmission-sig'];
    const transmissionTime = headers['paypal-transmission-time'];
    const certUrl = headers['paypal-cert-url'];
    const authAlgo = headers['paypal-auth-algo'];

    if (!webhookId || !transmissionId || !transmissionSig) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason: 'Missing PayPal webhook verification headers',
      };
    }

    const token = await this.getAccessToken(input.context);
    const verifyRes = await fetch(
      `${this.getBaseUrl(input.context.mode)}/v1/notifications/verify-webhook-signature`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_algo: Array.isArray(authAlgo) ? authAlgo[0] : authAlgo,
          cert_url: Array.isArray(certUrl) ? certUrl[0] : certUrl,
          transmission_id: Array.isArray(transmissionId)
            ? transmissionId[0]
            : transmissionId,
          transmission_sig: Array.isArray(transmissionSig)
            ? transmissionSig[0]
            : transmissionSig,
          transmission_time: Array.isArray(transmissionTime)
            ? transmissionTime[0]
            : transmissionTime,
          webhook_id: webhookId,
          webhook_event: input.payload,
        }),
      },
    );

    const result = (await verifyRes.json().catch(() => ({}))) as any;
    const valid = result.verification_status === 'SUCCESS';
    const eventType = String(input.payload.event_type ?? '');
    const resource = (input.payload as any).resource || {};
    const paid = valid && eventType === 'PAYMENT.CAPTURE.COMPLETED';
    const currency = resource.amount?.currency_code
      ? String(resource.amount.currency_code).toUpperCase()
      : undefined;
    const amount =
      resource.amount?.value !== undefined
        ? Number(resource.amount.value)
        : undefined;

    return {
      verified: valid,
      eventId: String(input.payload.id ?? ''),
      orderId: resource.custom_id,
      providerOrderId: resource.supplementary_data?.related_ids?.order_id,
      providerPaymentId: resource.id,
      status: !valid
        ? OrderState.FAILED
        : paid
          ? OrderState.PAID
          : OrderState.CREATED,
      amount,
      amountMinor:
        amount !== undefined && currency
          ? toMinorUnits(amount, currency)
          : undefined,
      currency,
      failureReason: valid ? undefined : 'PayPal webhook verification failed',
    };
  }

  async testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }> {
    try {
      await this.getAccessToken(context);
      return { ok: true, message: `PayPal ${context.mode} OAuth verified.` };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'PayPal authentication failed',
      };
    }
  }
}
