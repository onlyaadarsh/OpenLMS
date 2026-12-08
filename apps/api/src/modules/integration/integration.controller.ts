import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AuthenticatedActor,
  CreateApiKeyInput,
  CreateApiKeySchema,
  CreateWebhookEndpointInput,
  CreateWebhookEndpointSchema,
  ImportScormManifestInput,
  ImportScormManifestSchema,
  Permission,
  UpdateWebhookEndpointInput,
  UpdateWebhookEndpointSchema,
  XapiStatementInput,
  XapiStatementInputSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { ScormAdapter } from './adapters/scorm.adapter';
import { ApiKeyService } from './service/api-key.service';
import { WebhookDispatcherService } from './service/webhook-dispatcher.service';
import { XapiService } from './service/xapi.service';

@ApiTags('Integrations & Extensibility')
@Controller('integrations')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class IntegrationController {
  constructor(
    private readonly webhookDispatcher: WebhookDispatcherService,
    private readonly apiKeyService: ApiKeyService,
    private readonly scormAdapter: ScormAdapter,
    private readonly xapiService: XapiService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('webhooks')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  listWebhooks() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.webhookDispatcher.listEndpoints(tenantId);
  }

  @Post('webhooks')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  createWebhook(
    @Body(new ZodValidationPipe(CreateWebhookEndpointSchema))
    body: CreateWebhookEndpointInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.webhookDispatcher.createEndpoint(tenantId, body);
  }

  @Put('webhooks/:id')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  updateWebhook(
    @Param('id') endpointId: string,
    @Body(new ZodValidationPipe(UpdateWebhookEndpointSchema))
    body: UpdateWebhookEndpointInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.webhookDispatcher.updateEndpoint(tenantId, endpointId, body);
  }

  @Delete('webhooks/:id')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  deleteWebhook(@Param('id') endpointId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.webhookDispatcher.deleteEndpoint(tenantId, endpointId);
  }

  @Post('webhooks/:id/ping')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  pingWebhook(@Param('id') endpointId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.webhookDispatcher.pingEndpoint(tenantId, endpointId);
  }

  @Get('webhooks/deliveries')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  listWebhookDeliveries() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.webhookDispatcher.listDeliveries(tenantId);
  }

  @Get('api-keys')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  listApiKeys() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.apiKeyService.listKeys(tenantId);
  }

  @Post('api-keys')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  createApiKey(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(CreateApiKeySchema))
    body: CreateApiKeyInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.apiKeyService.createKey(tenantId, actor.userId, body);
  }

  @Delete('api-keys/:id')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  revokeApiKey(@Param('id') keyId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.apiKeyService.revokeKey(tenantId, keyId);
  }

  @Get('scorm/export/:courseId')
  @RequirePermissions(Permission.COURSE_READ)
  async exportCourseScorm(
    @Param('courseId') courseId: string,
    @Res() res: Response,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    const pkg = await this.scormAdapter.exportCoursePackage(tenantId, courseId);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${pkg.filename}"`,
    );
    res.send(pkg.buffer);
  }

  @Post('scorm/import')
  @RequirePermissions(Permission.COURSE_CREATE)
  importCourseScorm(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(ImportScormManifestSchema))
    body: ImportScormManifestInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.scormAdapter.importManifestAsCourse(
      tenantId,
      actor.userId,
      body,
    );
  }

  @Get('xapi/statements')
  @RequirePermissions(Permission.INTEGRATION_MANAGE)
  listXapiStatements() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.xapiService.listRecentStatements(tenantId);
  }

  @Post('xapi/statements')
  ingestXapiStatement(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(XapiStatementInputSchema))
    body: XapiStatementInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.xapiService.ingestStatement(tenantId, actor.userId, body);
  }
}
