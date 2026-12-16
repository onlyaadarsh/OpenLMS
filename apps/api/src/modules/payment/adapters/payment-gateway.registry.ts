import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import type { PaymentGatewayDescriptor } from '@openlms/types';
import { CashfreeAdapter } from './cashfree.adapter';
import { EpayAdapter } from './epay.adapter';
import { ManualAdapter } from './manual.adapter';
import { PaymentGatewayAdapter } from './payment-gateway.interface';
import { PayPalAdapter } from './paypal.adapter';
import { RazorpayAdapter } from './razorpay.adapter';
import { StripeAdapter } from './stripe.adapter';

@Injectable()
export class PaymentGatewayRegistry {
  private readonly adapters = new Map<string, PaymentGatewayAdapter>();

  constructor(
    epayAdapter: EpayAdapter,
    razorpayAdapter: RazorpayAdapter,
    stripeAdapter: StripeAdapter,
    paypalAdapter: PayPalAdapter,
    manualAdapter: ManualAdapter,
    @Optional() cashfreeAdapter?: CashfreeAdapter,
  ) {
    this.register(epayAdapter);
    this.register(stripeAdapter);
    this.register(razorpayAdapter);
    this.register(paypalAdapter);
    if (cashfreeAdapter) {
      this.register(cashfreeAdapter);
    }
    this.register(manualAdapter);
  }

  register(adapter: PaymentGatewayAdapter): void {
    this.adapters.set(adapter.providerId.toLowerCase(), adapter);
  }

  getAdapter(providerId: string): PaymentGatewayAdapter {
    const adapter = this.adapters.get((providerId || '').toLowerCase());
    if (!adapter) {
      throw new BadRequestException(
        `Unsupported payment gateway provider: ${providerId}`,
      );
    }
    return adapter;
  }

  listDescriptors(): PaymentGatewayDescriptor[] {
    return Array.from(this.adapters.values()).map((a) => a.descriptor);
  }
}
