import { Logger, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserController } from './controller/user.controller';
import { UserRepository } from '../user/repository/user.repository';
import { UserSchema, userSchema } from './schema/userSchema';
import { Wallet, WalletSchema } from './schema/wallet.schema';
import { UserService } from './service/user.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: UserSchema.name, schema: userSchema }]),
    MongooseModule.forFeature([{ name: Wallet.name, schema: WalletSchema }]),
  ],
  controllers: [UserController],
  providers: [UserRepository, UserService, Logger],
  exports: [UserRepository, UserService],
})
export class UserModule {}
