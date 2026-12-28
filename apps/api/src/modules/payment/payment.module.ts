import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CourseModule } from 'src/modules/course/course.module';
import { EnrollmentModule } from 'src/modules/enrollment/enrollment.module';
import { NotificationModule } from 'src/modules/notification/notification.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { UserModule } from 'src/modules/user/user.module';
import { CashfreeAdapter } from './adapters/cashfree.adapter';
import { EpayAdapter } from './adapters/epay.adapter';
import { ManualAdapter } from './adapters/manual.adapter';
import { PayPalAdapter } from './adapters/paypal.adapter';
import { PaymentGatewayRegistry } from './adapters/payment-gateway.registry';
import { RazorpayAdapter } from './adapters/razorpay.adapter';
import { StripeAdapter } from './adapters/stripe.adapter';
import { PaymentWebhookController } from './controller/payment-webhook.controller';
import { PaymentController } from './controller/payment.controller';
import { PaymentRepository } from './repository/payment.repository';
import { Coupon, CouponSchema } from './schemas/coupon.schema';
import { Order, OrderSchema } from './schemas/order.schema';
import {
  PaymentGatewayConfig,
  PaymentGatewayConfigSchema,
} from './schemas/payment-gateway-config.schema';
import { CredentialEncryptionService } from './security/credential-encryption.service';
import { PaymentCheckoutService } from './service/payment-checkout.service';
import { PaymentConfigService } from './service/payment-config.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: PaymentGatewayConfig.name,
        schema: PaymentGatewayConfigSchema,
      },
      { name: Order.name, schema: OrderSchema },
      { name: Coupon.name, schema: CouponSchema },
    ]),
    forwardRef(() => CourseModule),
    forwardRef(() => EnrollmentModule),
    forwardRef(() => TenantModule),
    NotificationModule,
    UserModule,
  ],
  controllers: [PaymentController, PaymentWebhookController],
  providers: [
    CredentialEncryptionService,
    EpayAdapter,
    StripeAdapter,
    RazorpayAdapter,
    PayPalAdapter,
    CashfreeAdapter,
    ManualAdapter,
    PaymentGatewayRegistry,
    PaymentRepository,
    PaymentConfigService,
    PaymentCheckoutService,
  ],
  exports: [
    CredentialEncryptionService,
    PaymentGatewayRegistry,
    PaymentConfigService,
    PaymentCheckoutService,
    PaymentRepository,
  ],
})
export class PaymentModule {}
