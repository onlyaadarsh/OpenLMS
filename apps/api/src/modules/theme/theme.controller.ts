import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedActor,
  Permission,
  ThemeConfig,
  ThemeConfigSchema,
} from '@openlms/types';
import { z } from 'zod';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { ThemeService } from './theme.service';

const PublishThemeOptionsSchema = z
  .object({
    autoFixContrast: z.boolean().optional(),
  })
  .default({});

@ApiTags('Themes')
@Controller('themes')
@UseGuards(TenantGuard)
export class ThemeController {
  constructor(
    private readonly themeService: ThemeService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('public')
  getPublicTheme(@Query('locale') locale = 'en') {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.themeService.getPublishedTheme(tenantId, locale);
  }

  @Get('draft')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_READ)
  getDraftTheme() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.themeService.getDraftTheme(tenantId);
  }

  @Put('draft')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_WRITE)
  saveDraftTheme(
    @Body(new ZodValidationPipe(ThemeConfigSchema)) body: ThemeConfig,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.themeService.saveDraftTheme(tenantId, body);
  }

  @Post('publish')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_PUBLISH)
  publishTheme(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(PublishThemeOptionsSchema))
    body: { autoFixContrast?: boolean },
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.themeService.publishTheme(tenantId, actor.userId, body);
  }

  @Post('rollback/:version')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_PUBLISH)
  rollbackTheme(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('version', ParseIntPipe) version: number,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.themeService.rollbackTheme(tenantId, version, actor.userId);
  }

  @Get('history')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_READ)
  listHistory() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.themeService.listHistory(tenantId);
  }

  @Post('contrast-check')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_READ)
  checkContrast(
    @Body(new ZodValidationPipe(ThemeConfigSchema)) body: ThemeConfig,
  ) {
    return this.themeService.checkContrast(body);
  }

  @Post('contrast-autofix')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.THEME_WRITE)
  autoFixContrast(
    @Body(new ZodValidationPipe(ThemeConfigSchema)) body: ThemeConfig,
  ) {
    return this.themeService.autoFixContrast(body);
  }
}
