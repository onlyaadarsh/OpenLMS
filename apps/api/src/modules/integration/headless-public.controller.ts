import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ApiKeyScope,
  XapiStatementInput,
  XapiStatementInputSchema,
} from '@openlms/types';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CourseService } from 'src/modules/course/service/course.service';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import { ApiKeyGuard, RequireApiKeyScopes } from './guards/api-key.guard';
import { XapiService } from './service/xapi.service';

@ApiTags('Public Headless API')
@Controller('public/headless')
@UseGuards(ApiKeyGuard)
export class HeadlessPublicController {
  constructor(
    private readonly courseService: CourseService,
    private readonly xapiService: XapiService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('courses')
  @RequireApiKeyScopes(ApiKeyScope.COURSES_READ)
  listCourses(
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.listPublicCatalog(tenantId, {
      category,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 12,
    });
  }

  @Get('courses/:slug')
  @RequireApiKeyScopes(ApiKeyScope.COURSES_READ)
  getCourseDetail(@Param('slug') slug: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.getPublicCourseBySlug(tenantId, slug);
  }

  @Post('xapi/statements')
  @RequireApiKeyScopes(ApiKeyScope.XAPI_WRITE)
  ingestExternalXapi(
    @Body(new ZodValidationPipe(XapiStatementInputSchema))
    body: XapiStatementInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.xapiService.ingestStatement(tenantId, undefined, body);
  }
}
