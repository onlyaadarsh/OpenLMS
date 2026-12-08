import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { logger } from './logger/logger.winston';
import { WinstonModule } from 'nest-winston';
import cookieParser from 'cookie-parser';
import { RequestIdMiddleware } from './middleware/requestId.middleware';
import { HttpLoggingInterceptor } from './interceptors/logging.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: WinstonModule.createLogger({ instance: logger }),
    snapshot: true,
  });

  const config = new DocumentBuilder()
    .setTitle('OpenLMS API')
    .setDescription('Open Source Customizable LMS API')
    .setVersion('1.0')
    .addTag('OpenLMS')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  app.enableCors({
    origin: process.env.CLIENT_HOMEPAGE || 'http://localhost:3000',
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
