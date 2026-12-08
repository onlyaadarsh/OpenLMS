import { BadRequestException, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import {
  OrderState,
  PaymentGatewayDescriptor,
  PaymentProviderId,
} from '@openlms/types';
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
export class StripeAdapter implements PaymentGatewayAdapter {
  readonly providerId = PaymentProviderId.STRIPE;

  readonly descriptor: PaymentGatewayDescriptor = {
    providerId: PaymentProviderId.STRIPE,
    name: 'Stripe',
    description: 'Global cards, Apple Pay, Google Pay, SEPA, and Stripe Connect.',
    supportsWebhooks: true,
    supportsStatusQuery: true,
    defaultCurrencies: ['USD', 'EUR', 'GBP', 'AUD', 'CAD'],
    credentialSchema: [
      {
        key: 'publishableKey',
        label: 'Publishable Key',
        type: 'text',
        required: true,
        placeholder: 'pk_test_...',
      },
      {
        key: 'secretKey',
        label: 'Secret Key',
        type: 'secret',
        required: true,
        placeholder: 'sk_test_...',
      },
      {
        key: 'connectedAccountId',
        label: 'Stripe Connect Account ID (Optional)',
        type: 'text',
        required: false,
        placeholder: 'acct_...',
      },
    ],
  };

  private createClient(secretKey?: string): Stripe {
    if (!secretKey) {
      throw new BadRequestException('Stripe secretKey is missing');
    }
    return new Stripe(secretKey);
  }

  async createCheckout(
    input: GatewayCreateCheckoutInput,
  ): Promise<GatewayCheckoutResult> {
    const client = this.createClient(input.context.credentials.secretKey);
    const connectedAccountId = input.context.credentials.connectedAccountId;

    const successUrl = new URL(input.returnUrl);
    successUrl.searchParams.set('orderId', input.orderId);
    successUrl.searchParams.set('provider', this.providerId);
    successUrl.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');

    const session = await client.checkout.sessions.create(
      {
        mode: 'payment',
        client_reference_id: input.orderId,
        customer_email: input.customerEmail,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: input.currency.toLowerCase(),
              unit_amount: input.amountMinor,
              product_data: {
                name: input.courseTitle,
              },
            },
          },
        ],
        metadata: {
          tenantId: input.context.tenantId,
          orderId: input.orderId,
          courseId: input.courseId,
        },
        success_url: successUrl.toString().replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'),
        cancel_url: input.cancelUrl,
      },
      connectedAccountId ? { stripeAccount: connectedAccountId } : undefined,
    );

    if (!session.url) {
      throw new BadRequestException('Stripe Checkout Session did not return a URL');
    }

    return {
      providerOrderId: session.id,
      initialStatus: OrderState.CREATED,
      action: {
        type: 'redirect_url',
        checkoutUrl: session.url,
      },
    };
  }

  async queryStatus(
    _orderId: string,
    providerOrderId: string | undefined,
    _expectedAmountMinor: number,
    _expectedCurrency: string,
    context: GatewayExecutionContext,
  ): Promise<PaymentVerificationResult> {
    if (!providerOrderId) {
      return {
        verified: false,
        status: OrderState.FAILED,
        failureReason: 'Missing Stripe session ID',
      };
    }

    const client = this.createClient(context.credentials.secretKey);
    const connectedAccountId = context.credentials.connectedAccountId;
    const session = await client.checkout.sessions.retrieve(
      providerOrderId,
      {},
      connectedAccountId ? { stripeAccount: connectedAccountId } : undefined,
    );

    const paid = session.payment_status === 'paid';
    return {
      verified: paid,
      status: paid ? OrderState.PAID : OrderState.CREATED,
      providerOrderId: session.id,
      providerPaymentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id,
      verifiedAmountMinor: session.amount_total ?? undefined,
      verifiedCurrency: session.currency?.toUpperCase(),
      failureReason: paid ? undefined : `Stripe status is ${session.payment_status}`,
    };
  }

  async verifyPayment(
    input: GatewayVerifyPaymentInput,
  ): Promise<PaymentVerificationResult> {
    const sessionId =
      String(input.payload.session_id ?? input.payload.sessionId ?? '') ||
      input.providerOrderId;
    return this.queryStatus(
      input.orderId,
      sessionId,
      input.expectedAmountMinor,
      input.expectedCurrency,
      input.context,
    );
  }

  async verifyWebhook(
    input: GatewayWebhookVerifyInput,
  ): Promise<GatewayWebhookEventResult> {
    const sigHeader = input.headers['stripe-signature'];
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    const webhookSecret = input.context.webhookSecret;

    if (!signature || !webhookSecret) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason: 'Missing Stripe webhook signature or webhook secret',
      };
    }

    const client = this.createClient(input.context.credentials.secretKey);
    let event: Stripe.Event;
    try {
      event = client.webhooks.constructEvent(
        input.rawBody,
        signature,
        webhookSecret,
      );
    } catch (err) {
      return {
        verified: false,
        eventId: '',
        status: OrderState.FAILED,
        failureReason: err instanceof Error ? err.message : 'Invalid Stripe webhook',
      };
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const paid = session.payment_status === 'paid';
      return {
        verified: true,
        eventId: event.id,
        orderId: session.client_reference_id || session.metadata?.orderId,
        providerOrderId: session.id,
        providerPaymentId:
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id,
        status: paid ? OrderState.PAID : OrderState.CREATED,
        amountMinor: session.amount_total ?? undefined,
        currency: session.currency?.toUpperCase(),
      };
    }

    if (event.type === 'checkout.session.expired' || event.type === 'payment_intent.payment_failed') {
      const obj = event.data.object as any;
      return {
        verified: true,
        eventId: event.id,
        orderId: obj.client_reference_id || obj.metadata?.orderId,
        providerOrderId: obj.id,
        status: OrderState.FAILED,
        failureReason: event.type,
      };
    }

    return {
      verified: true,
      eventId: event.id,
      status: OrderState.CREATED,
    };
  }

  async testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }> {
    const client = this.createClient(context.credentials.secretKey);
    try {
      await client.balance.retrieve();
      return { ok: true, message: `Stripe ${context.mode} API connection succeeded.` };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Stripe authentication failed',
      };
    }
  }
}
