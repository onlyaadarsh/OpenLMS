import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AskTutorInput,
  AskTutorInputSchema,
  AuthenticatedActor,
  GenerateCourseOutlineInput,
  GenerateCourseOutlineInputSchema,
  GenerateQuizSummaryInput,
  GenerateQuizSummaryInputSchema,
  IndexCourseInput,
  IndexCourseInputSchema,
  Permission,
  SuggestThemeCopyInput,
  SuggestThemeCopyInputSchema,
  TestAiConnectionInput,
  TestAiConnectionInputSchema,
  UpdateAiConfigInput,
  UpdateAiConfigInputSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { AiConfigService } from './service/ai-config.service';
import { AiCopilotService } from './service/ai-copilot.service';
import { AiIndexerService } from './service/ai-indexer.service';
import { AiTutorService } from './service/ai-tutor.service';

@ApiTags('AI Copilot')
@Controller('ai')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class AiController {
  constructor(
    private readonly aiConfigService: AiConfigService,
    private readonly aiCopilotService: AiCopilotService,
    private readonly aiIndexerService: AiIndexerService,
    private readonly aiTutorService: AiTutorService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('config')
  @RequirePermissions(Permission.AI_CONFIGURE)
  getConfig() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiConfigService.getAdminConfig(tenantId);
  }

  @Put('config')
  @RequirePermissions(Permission.AI_CONFIGURE)
  upsertConfig(
    @Body(new ZodValidationPipe(UpdateAiConfigInputSchema))
    body: UpdateAiConfigInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiConfigService.upsertConfig(tenantId, body);
  }

  @Post('config/test')
  @RequirePermissions(Permission.AI_CONFIGURE)
  testConnection(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(TestAiConnectionInputSchema))
    body: TestAiConnectionInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiCopilotService.testConnection(
      tenantId,
      actor.userId,
      body.provider,
    );
  }

  @Get('usage')
  @RequirePermissions(Permission.AI_CONFIGURE)
  getUsageSummary(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiCopilotService.getUsageSummary(tenantId, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('copilot/course-outline')
  @RequirePermissions(Permission.COURSE_CREATE)
  generateCourseOutline(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(GenerateCourseOutlineInputSchema))
    body: GenerateCourseOutlineInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiCopilotService.generateCourseOutline(
      tenantId,
      actor.userId,
      body,
    );
  }

  @Post('copilot/quiz-summary')
  @RequirePermissions(Permission.COURSE_CREATE)
  generateQuizSummary(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(GenerateQuizSummaryInputSchema))
    body: GenerateQuizSummaryInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiCopilotService.generateQuizAndSummary(
      tenantId,
      actor.userId,
      body,
    );
  }

  @Post('copilot/theme-copy')
  @RequirePermissions(Permission.THEME_WRITE)
  suggestThemeCopy(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(SuggestThemeCopyInputSchema))
    body: SuggestThemeCopyInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiCopilotService.suggestThemeAndCopy(
      tenantId,
      actor.userId,
      body,
    );
  }

  @Post('rag/index-course')
  @RequirePermissions(Permission.COURSE_UPDATE)
  indexCourse(
    @Body(new ZodValidationPipe(IndexCourseInputSchema))
    body: IndexCourseInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiIndexerService.indexCourse(tenantId, body.courseId, {
      throwIfMissing: true,
    });
  }

  @Get('rag/status/:courseId')
  @RequirePermissions(Permission.COURSE_UPDATE)
  getCourseIndexStatus(@Param('courseId') courseId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiIndexerService.getCourseIndexStatus(tenantId, courseId);
  }

  @Post('tutor/ask')
  @RequirePermissions(Permission.AI_USE)
  askTutor(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(AskTutorInputSchema))
    body: AskTutorInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.aiTutorService.askTutor(tenantId, actor, body);
  }
}
