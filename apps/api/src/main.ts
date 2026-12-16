import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { logger } from './logger/logger.winston';
import { WinstonModule } from 'nest-winston';
import cookieParser from 'cookie-parser';
import { RequestIdMiddleware } from './middleware/requestId.middleware';
import { HttpLoggingInterceptor } from './interceptors/logging.interceptor';
import { createCorsOriginValidator } from './modules/common/utils/request-origin';
import { TenantService } from './modules/tenant/tenant.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: WinstonModule.createLogger({ instance: logger }),
    snapshot: true,
  });

  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', 'loopback, linklocal, uniquelocal');

  const config = new DocumentBuilder()
    .setTitle('OpenLMS API')
    .setDescription('Open Source Customizable LMS API')
    .setVersion('1.0')
    .addTag('OpenLMS')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const tenantService = app.get(TenantService);
  app.enableCors({
    origin: createCorsOriginValidator({
      clientHomepage: process.env.CLIENT_HOMEPAGE,
      corsOrigins: process.env.CORS_ORIGINS,
      baseDomain: process.env.PLATFORM_BASE_DOMAIN,
      nodeEnv: process.env.NODE_ENV,
      isVerifiedHost: async (hostname) =>
        Boolean(await tenantService.resolveByHost(hostname)),
    }),
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.use(new RequestIdMiddleware().use);
  app.useGlobalInterceptors(new HttpLoggingInterceptor(logger));

  app.useGlobalPipes(new ValidationPipe());
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });
  await app.listen(process.env.PORT || 4000);
}
bootstrap();
