import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  AuthenticatedActor,
  IssueCertificateInput,
  IssueCertificateInputSchema,
  Permission,
  RevokeCertificateInput,
  RevokeCertificateInputSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { CertificateService } from './certificate.service';

@ApiTags('Certificates')
@Controller('certificates')
export class CertificateController {
  constructor(
    private readonly certificateService: CertificateService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('verify/:credentialId')
  verifyPublicCredential(@Param('credentialId') credentialId: string) {
    return this.certificateService.verifyPublicCredential(credentialId);
  }

  @Get('my')
  @UseGuards(JwtAuthGuard, TenantGuard)
  listMyCertificates(@CurrentActor() actor: AuthenticatedActor) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.certificateService.listMyCertificates(tenantId, actor.userId);
  }

  @Get('tenant')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.CERTIFICATE_ISSUE)
  listTenantCertificates() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.certificateService.listTenantCertificates(tenantId);
  }

  @Post('issue')
  @UseGuards(JwtAuthGuard, TenantGuard)
  issueCertificate(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(IssueCertificateInputSchema))
    body: IssueCertificateInput,
    @Req() req: Request,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    const isAdminIssuer =
      actor.isSuperAdmin ||
      actor.permissions.includes(Permission.CERTIFICATE_ISSUE);
    const targetUserId =
      body.userId && isAdminIssuer ? body.userId : actor.userId;

    const tenantHost = req.headers['x-tenant-host'] as string | undefined;
    const proto =
      (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol;
    const siteOrigin = tenantHost ? `${proto}://${tenantHost}` : undefined;

    return this.certificateService.issueForCompletedEnrollment(
      tenantId,
      targetUserId,
      body.courseId,
      {
        recipientNameOverride: body.recipientName,
        adminOverride: isAdminIssuer && Boolean(body.userId),
        siteOrigin,
      },
    );
  }

  @Post(':credentialId/revoke')
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
  @RequirePermissions(Permission.CERTIFICATE_ISSUE)
  revokeCertificate(
    @Param('credentialId') credentialId: string,
    @Body(new ZodValidationPipe(RevokeCertificateInputSchema))
    body: RevokeCertificateInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.certificateService.revokeCertificate(
      tenantId,
      credentialId,
      body.reason,
    );
  }

  @Get(':credentialId/pdf')
  @UseGuards(JwtAuthGuard, TenantGuard)
  async downloadPdf(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('credentialId') credentialId: string,
    @Res() res: Response,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    const { buffer, filename } =
      await this.certificateService.downloadPdfBuffer(
        tenantId,
        actor,
        credentialId,
      );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.send(buffer);
  }
}
