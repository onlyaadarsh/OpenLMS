import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PlanCatalogService } from './plan-catalog.service';

@ApiTags('Pricing')
@Controller('pricing')
export class PricingController {
  constructor(private readonly planCatalogService: PlanCatalogService) {}

  @Get('plans')
  async listPublicPlans() {
    return { plans: await this.planCatalogService.listPublicPlans() };
  }
}
