import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaymentModule } from 'src/modules/payment/payment.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { UserModule } from 'src/modules/user/user.module';
import { SubscriptionModule } from 'src/modules/subscription/subscription.module';
import { PlatformBillingController } from './platform-billing.controller';
import { PlatformBillingService } from './platform-billing.service';
import { PlatformWelcomeEmailService } from './platform-welcome-email.service';
import {
  PlatformSubscriptionOrder,
  PlatformSubscriptionOrderSchema,
} from './schemas/platform-subscription-order.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: PlatformSubscriptionOrder.name,
        schema: PlatformSubscriptionOrderSchema,
      },
    ]),
    PaymentModule,
    TenantModule,
    UserModule,
    SubscriptionModule,
  ],
  controllers: [PlatformBillingController],
  providers: [PlatformBillingService, PlatformWelcomeEmailService],
  exports: [PlatformBillingService, PlatformWelcomeEmailService],
})
export class PlatformBillingModule {}
