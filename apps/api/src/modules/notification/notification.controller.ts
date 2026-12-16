import { Body, Controller, Get, Optional, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AuthenticatedActor,
  Permission,
  PreviewEmailInput,
  PreviewEmailInputSchema,
  SendTestEmailInput,
  SendTestEmailInputSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { resolveTenantSiteOrigin } from 'src/modules/common/utils/request-origin';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { NotificationService } from './notification.service';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly requestContext: RequestContext,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private extractSiteOrigin(req: Request): string | undefined {
    return resolveTenantSiteOrigin({
      req,
      tenantSlug: this.requestContext.get('tenantSlug'),
      clientHomepage:
        this.configService?.get<string>('CLIENT_PAGE') ||
        process.env.CLIENT_HOMEPAGE,
    });
  }

  @Post('preview')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_READ)
  previewEmail(
    @Body(new ZodValidationPipe(PreviewEmailInputSchema))
    body: PreviewEmailInput,
    @Req() req: Request,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.notificationService.renderPreview(
      tenantId,
      body,
      this.extractSiteOrigin(req),
    );
  }

  @Post('test-email')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_WRITE)
  sendTestEmail(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(SendTestEmailInputSchema))
    body: SendTestEmailInput,
    @Req() req: Request,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.notificationService.sendBrandedEmail(
      tenantId,
      body.toEmail || actor.email,
      {
        ...body,
        siteOrigin: this.extractSiteOrigin(req),
      },
    );
  }

  @Get('logs')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_READ)
  listLogs(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.notificationService.listLogs(tenantId, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }
}
