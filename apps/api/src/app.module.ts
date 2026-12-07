import { Logger, Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule } from '@nestjs/config';
import { dbNamespaceConfig } from './config/db.config';
import { config } from './config/configuration';
import * as Joi from 'joi';
import { DatabaseModule } from './db/db.module';
import { UserModule } from './modules/user/user.module';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { GlobalExceptionFilter } from './middleware/globalExceptionHandler.middleware';
import { AuthModule } from './modules/auth/auth.module';
import { CourseModule } from './modules/course/course.module';
import { ProjectModule } from './modules/project/project.module';
import { PaymentModule } from './modules/payments/payment.module';
import { paymentConfig } from './config/paymentConfig';
import { CreatorModule } from './modules/creator/creator.module';
import { RequestContextModule } from './modules/common/context/requestContext.module';
import { RequestContextInterceptor } from './modules/common/interceptor/requestContext.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [
        `.env.${process.env.NODE_ENV || 'development'}`,
        `../../.env.${process.env.NODE_ENV || 'development'}`,
      ],
      load: [dbNamespaceConfig, config, paymentConfig],
      cache: true,
      isGlobal: true,
      validationSchema: Joi.object({
        NODE_ENV: Joi.string()
          .valid('development', 'production', 'test', 'provision')
          .default('development'),
        PORT: Joi.number().port().default(3000),
      }),
    }),
    DatabaseModule,
    UserModule,
    AuthModule,
    CourseModule,
    ProjectModule,
    PaymentModule,
    CreatorModule,
    RequestContextModule,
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
