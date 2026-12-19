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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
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

    if (resolved) {
      return resolved;
    }

    const paused = await this.tenantService.getPausedTenantSummary({
      host,
      slug,
    });
    if (paused) {
      return paused;
    }

    throw new NotFoundException('Tenant not found');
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
    @Req() req: Request,
  ) {
    const rawOrigin =
      (req.headers['x-forwarded-host'] as string | undefined) ||
      (req.headers.origin as string | undefined) ||
      req.headers.host;
    let requestOriginHost: string | undefined;
    if (rawOrigin) {
      try {
        requestOriginHost = rawOrigin.includes('://')
          ? new URL(rawOrigin).hostname
          : rawOrigin;
      } catch {
        requestOriginHost = rawOrigin;
      }
    }
    return this.tenantService.createTenant(actor.userId, body, {
      requestOriginHost,
    });
  }

  @Get('my-workspaces')
  @UseGuards(JwtAuthGuard)
  listMyWorkspaces(
    @CurrentActor() actor: AuthenticatedActor,
    @Req() req: Request,
  ) {
    const forwardedHost = req.headers['x-forwarded-host'] as string | undefined;
    const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined) || 'http';
    const rawOrigin =
      (req.headers.origin as string | undefined) ||
      (forwardedHost ? `${forwardedProto}://${forwardedHost}` : undefined);
    return this.tenantService.listUserWorkspaces(actor.userId, rawOrigin);
  }

  @Post(':tenantId/activate')
  @UseGuards(JwtAuthGuard)
  activateWorkspace(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('tenantId') tenantId: string,
  ) {
    return this.tenantService.activateOwnedWorkspace(actor.userId, tenantId);
  }

  @Get('current')
  @UseGuards(TenantGuard)
  getCurrentTenant() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.getTenantDetails(tenantId);
  }

  @Get('current/usage')
  @UseGuards(TenantGuard)
  getCurrentTenantUsage() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.tenantService.getTenantUsage(tenantId);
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
