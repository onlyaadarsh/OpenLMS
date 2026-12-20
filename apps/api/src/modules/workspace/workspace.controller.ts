import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthenticatedActor } from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { TenantService } from 'src/modules/tenant/tenant.service';

@ApiTags('Workspace')
@Controller('workspace')
@UseGuards(JwtAuthGuard)
export class WorkspaceController {
  constructor(private readonly tenantService: TenantService) {}

  @Get('quotas')
  getQuotas(@CurrentActor() actor: AuthenticatedActor) {
    return this.tenantService.getWorkspaceQuotas(actor.userId);
  }
}
