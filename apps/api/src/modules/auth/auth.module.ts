import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { PassportModule } from '@nestjs/passport';
import { MembershipModule } from '../membership/membership.module';
import { NotificationModule } from '../notification/notification.module';
import { CredentialEncryptionService } from '../payment/security/credential-encryption.service';
import { TenantModule } from '../tenant/tenant.module';
import { UserModule } from '../user/user.module';
import { AuthController } from './controller/auth.controller';
import {
  TenantAuthConfig,
  TenantAuthConfigSchema,
} from './schema/tenant-auth-config.schema';
import { AuthService } from './service/auth.service';
import { TenantGoogleOAuthService } from './service/tenant-google-oauth.service';
import { GoogleStrategy } from './strategy/google.strategy';
import { JwtStrategy } from './strategy/jwt.strategy';
import { LocalStrategy } from './strategy/local.strategy';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TenantAuthConfig.name, schema: TenantAuthConfigSchema },
    ]),
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret:
          configService.get<string>('JWT_SECRET_KEY') ||
          'default_jwt_secret_key',
        signOptions: {
          expiresIn:
            configService.get<string>('JWT_EXPIRATION_TIME') || '24h',
        },
      }),
    }),
    UserModule,
    MembershipModule,
    TenantModule,
    NotificationModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    CredentialEncryptionService,
    TenantGoogleOAuthService,
    LocalStrategy,
    JwtStrategy,
    GoogleStrategy,
    Logger,
  ],
  exports: [AuthService, TenantGoogleOAuthService],
})
export class AuthModule {}
