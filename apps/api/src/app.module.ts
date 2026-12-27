import { Logger, Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { dbNamespaceConfig } from './config/db.config';
import { config } from './config/configuration';
import * as Joi from 'joi';
import { DatabaseModule } from './db/db.module';
import { CacheModule } from './modules/cache/cache.module';
import { UserModule } from './modules/user/user.module';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { GlobalExceptionFilter } from './middleware/globalExceptionHandler.middleware';
import { AuthModule } from './modules/auth/auth.module';
import { CourseModule } from './modules/course/course.module';
import { ProjectModule } from './modules/project/project.module';
import { PaymentModule } from './modules/payment/payment.module';
import { CreatorModule } from './modules/creator/creator.module';
import { RequestContextModule } from './modules/common/context/requestContext.module';
import { RequestContextInterceptor } from './modules/common/interceptor/requestContext.interceptor';
import { MembershipModule } from './modules/membership/membership.module';
import { ThemeModule } from './modules/theme/theme.module';
import { TenantModule } from './modules/tenant/tenant.module';
import { StorageModule } from './modules/storage/storage.module';
import { EnrollmentModule } from './modules/enrollment/enrollment.module';
import { NotificationModule } from './modules/notification/notification.module';
import { CertificateModule } from './modules/certificate/certificate.module';
import { AiModule } from './modules/ai/ai.module';
import { IntegrationModule } from './modules/integration/integration.module';
import { PlatformPlansModule } from './modules/platform-plans/platform-plans.module';
import { PlatformBillingModule } from './modules/platform-billing/platform-billing.module';
import { VideoModule } from './modules/video/video.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [
        `.env.${process.env.NODE_ENV || 'development'}`,
        `../../.env.${process.env.NODE_ENV || 'development'}`,
      ],
      load: [dbNamespaceConfig, config],
      cache: true,
      isGlobal: true,
      validationSchema: Joi.object({
        NODE_ENV: Joi.string()
          .valid('development', 'production', 'test', 'provision')
          .default('development'),
        PORT: Joi.number().port().default(4000),
        CONTACT_INBOX_EMAIL: Joi.string().allow('').optional(),
      }),
    }),
    CacheModule,
    RequestContextModule,
    DatabaseModule,
    PlatformPlansModule,
    StorageModule,
    MembershipModule,
    ThemeModule,
    TenantModule,
    UserModule,
    AuthModule,
    CourseModule,
    EnrollmentModule,
    NotificationModule,
    CertificateModule,
    AiModule,
    IntegrationModule,
    VideoModule,
    WorkspaceModule,
    PlatformBillingModule,
    ProjectModule,
    PaymentModule,
    CreatorModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestContextInterceptor,
    },
  ],
})
export class AppModule {}
