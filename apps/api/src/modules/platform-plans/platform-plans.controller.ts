import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PlanCatalogService } from './plan-catalog.service';

@ApiTags('Platform Plans')
@Controller('platform-plans')
export class PlatformPlansController {
  constructor(private readonly planCatalogService: PlanCatalogService) {}

  @Get()
  async listPublicPlans() {
    const plans = await this.planCatalogService.listPublicPlans();
    return { plans };
  }
}
