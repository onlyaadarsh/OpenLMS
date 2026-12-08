import { Injectable } from '@nestjs/common';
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
export class ManualAdapter implements PaymentGatewayAdapter {
  readonly providerId = PaymentProviderId.MANUAL;

  readonly descriptor: PaymentGatewayDescriptor = {
    providerId: PaymentProviderId.MANUAL,
    name: 'Manual / Bank Transfer / Invoice',
    description:
      'Accept wire transfers, purchase orders, or offline invoices with admin approval.',
    supportsWebhooks: false,
    supportsStatusQuery: false,
    defaultCurrencies: ['USD', 'EUR', 'GBP', 'INR', 'NPR'],
    credentialSchema: [
      {
        key: 'instructions',
        label: 'Payment & Bank Transfer Instructions',
        type: 'text',
        required: true,
        placeholder:
          'Transfer to Bank IBAN XXXX and quote your invoice reference.',
      },
      {
        key: 'contactEmail',
        label: 'Billing Desk Email (Optional)',
        type: 'text',
        required: false,
        placeholder: 'billing@academy.com',
      },
    ],
  };

  async createCheckout(
    input: GatewayCreateCheckoutInput,
  ): Promise<GatewayCheckoutResult> {
    const instructions =
      input.context.credentials.instructions ||
      'Follow the billing instructions from your academy administrator and reference your invoice number.';

    const contactSuffix = input.context.credentials.contactEmail
      ? `\n\nSend payment proof to: ${input.context.credentials.contactEmail}`
      : '';

    return {
      providerOrderId: input.invoiceNumber || `MAN_${input.orderId.slice(-8)}`,
      initialStatus: OrderState.PENDING_APPROVAL,
      action: {
        type: 'manual_instructions',
        instructions: `${instructions}${contactSuffix}`,
        invoiceNumber: input.invoiceNumber,
      },
    };
  }

  async verifyPayment(
    input: GatewayVerifyPaymentInput,
  ): Promise<PaymentVerificationResult> {
    return {
      verified: false,
      status: OrderState.PENDING_APPROVAL,
      providerOrderId: input.providerOrderId,
      failureReason: 'Manual invoice orders require administrator approval',
    };
  }

  async verifyWebhook(
    _input: GatewayWebhookVerifyInput,
  ): Promise<GatewayWebhookEventResult> {
    return {
      verified: false,
      eventId: '',
      status: OrderState.PENDING_APPROVAL,
      failureReason: 'Manual gateway does not accept webhooks',
    };
  }

  async testConnection(
    context: GatewayExecutionContext,
  ): Promise<{ ok: boolean; message: string }> {
    const instructions = context.credentials.instructions;
    if (!instructions) {
      return {
        ok: false,
        message: 'Provide payment / invoice instructions before enabling.',
      };
    }
    return {
      ok: true,
      message: 'Manual / B2B invoice configuration ready.',
    };
  }
}
