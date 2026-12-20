import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlanCatalogService } from './plan-catalog.service';
import { PlatformPlansController } from './platform-plans.controller';
import { PricingController } from './pricing.controller';
import {
  PlatformPlanRecord,
  PlatformPlanRecordSchema,
} from './schemas/platform-plan.schema';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: PlatformPlanRecord.name,
        schema: PlatformPlanRecordSchema,
      },
    ]),
  ],
  controllers: [PlatformPlansController, PricingController],
  providers: [PlanCatalogService],
  exports: [PlanCatalogService],
})
export class PlatformPlansModule {}
