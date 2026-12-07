// src/payment/payment.module.ts
import { Logger, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaymentService } from './payment.service';
import { PaymentController } from './payment.controller';
import { Wallet, WalletSchema } from '../user/schema/wallet.schema';
import { Order, OrderSchema } from './schemas/order.schema';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Wallet.name, schema: WalletSchema }]),
    MongooseModule.forFeature([{ name: Order.name, schema: OrderSchema }]),
    UserModule,
  ],
  controllers: [PaymentController],
  providers: [PaymentService, Logger],
  exports: [PaymentService],
})
export class PaymentModule {}
