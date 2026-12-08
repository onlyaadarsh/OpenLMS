import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CourseModule } from 'src/modules/course/course.module';
import { EnrollmentModule } from 'src/modules/enrollment/enrollment.module';
import { PaymentModule } from 'src/modules/payment/payment.module';
import { ScormAdapter } from './adapters/scorm.adapter';
import { ApiKeyGuard } from './guards/api-key.guard';
import { HeadlessPublicController } from './headless-public.controller';
import { IntegrationController } from './integration.controller';
import { IntegrationRepository } from './repository/integration.repository';
import {
  HeadlessApiKey,
  HeadlessApiKeySchema,
} from './schemas/api-key.schema';
import {
  WebhookDelivery,
  WebhookDeliverySchema,
} from './schemas/webhook-delivery.schema';
import {
  WebhookEndpoint,
  WebhookEndpointSchema,
} from './schemas/webhook-endpoint.schema';
import {
  XapiStatement,
  XapiStatementSchema,
} from './schemas/xapi-statement.schema';
import { ApiKeyService } from './service/api-key.service';
import { WebhookDispatcherService } from './service/webhook-dispatcher.service';
import { XapiService } from './service/xapi.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WebhookEndpoint.name, schema: WebhookEndpointSchema },
      { name: WebhookDelivery.name, schema: WebhookDeliverySchema },
      { name: HeadlessApiKey.name, schema: HeadlessApiKeySchema },
      { name: XapiStatement.name, schema: XapiStatementSchema },
    ]),
    forwardRef(() => PaymentModule),
    forwardRef(() => CourseModule),
    forwardRef(() => EnrollmentModule),
  ],
  controllers: [IntegrationController, HeadlessPublicController],
  providers: [
    IntegrationRepository,
    WebhookDispatcherService,
    ApiKeyService,
    ApiKeyGuard,
    ScormAdapter,
    XapiService,
  ],
  exports: [
    WebhookDispatcherService,
    ApiKeyService,
    ScormAdapter,
    XapiService,
    IntegrationRepository,
  ],
})
export class IntegrationModule {}
