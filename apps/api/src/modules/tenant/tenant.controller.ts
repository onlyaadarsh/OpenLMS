import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AddCustomDomainInput,
  AddCustomDomainSchema,
  AuthenticatedActor,
  CreateTenantInput,
  CreateTenantSchema,
  Permission,
  UpdateTenantInput,
  UpdateTenantSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { TenantService } from './tenant.service';

@ApiTags('Tenants')
@Controller('tenants')
export class TenantController {
  constructor(
    private readonly tenantService: TenantService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('resolve')
  async resolveTenant(
    @Query('host') host?: string,
    @Query('slug') slug?: string,
  ) {
    if (!host && !slug) {
      throw new BadRequestException('Provide either host or slug query param');
    }

    const resolved = host
      ? await this.tenantService.resolveByHost(host)
      : await this.tenantService.resolveBySlug(slug!);

    if (!resolved) {
      throw new NotFoundException('Tenant not found');
    }

    return resolved;
  }

  @Get('domains/tls-check')
  async checkTlsAllowed(@Query('domain') domain?: string) {
    if (!domain) {
      throw new BadRequestException('Provide domain query parameter');
    }
    const result = await this.tenantService.checkTlsAllowed(domain);
    if (!result.allowed) {
      throw new NotFoundException('Domain is not authorized for TLS');
    }
    return result;
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  createTenant(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(CreateTenantSchema)) body: CreateTenantInput,
  ) {
    return this.tenantService.createTenant(actor.userId, body);
  }

  @Get('current')
  @UseGuards(TenantGuard)
  getCurrentTenant() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.getTenantDetails(tenantId);
  }

  @Patch('current')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  updateCurrentTenant(
    @Body(new ZodValidationPipe(UpdateTenantSchema)) body: UpdateTenantInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.updateTenant(tenantId, body);
  }

  @Post('current/domains')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  addCustomDomain(
    @Body(new ZodValidationPipe(AddCustomDomainSchema))
    body: AddCustomDomainInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.addCustomDomain(tenantId, body);
  }

  @Post('current/domains/:domainId/verify')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  verifyCustomDomain(@Param('domainId') domainId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.verifyCustomDomain(tenantId, domainId);
  }

  @Post('current/domains/:domainId/primary')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  setPrimaryDomain(@Param('domainId') domainId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.setPrimaryDomain(tenantId, domainId);
  }

  @Delete('current/domains/:domainId')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.TENANT_MANAGE)
  removeCustomDomain(@Param('domainId') domainId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.removeCustomDomain(tenantId, domainId);
  }
}
