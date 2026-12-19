import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedActor,
  CreateCourseInput,
  CreateCourseSchema,
  CreateLessonInput,
  CreateLessonSchema,
  CreateModuleInput,
  CreateModuleSchema,
  Permission,
  ReorderCurriculumInput,
  ReorderCurriculumSchema,
  UpdateCourseInput,
  UpdateCourseSchema,
} from '@openlms/types';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import {
  CourseService,
  PublicCourseDetailResult,
} from '../service/course.service';

@ApiTags('Courses')
@Controller('courses')
@UseGuards(TenantGuard)
export class CourseController {
  constructor(
    private readonly courseService: CourseService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get()
  listPublicCatalog(
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Query('accessType') accessType?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.listPublicCatalog(tenantId, {
      category,
      search,
      accessType,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('manage/list')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  listManagedCourses() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.listManagedCourses(tenantId);
  }

  @Get('manage/trash')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  listTrashedCourses() {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.listTrashedCourses(tenantId);
  }

  @Get('manage/:courseId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  getManagedCourse(
    @Param('courseId') courseId: string,
  ): Promise<PublicCourseDetailResult> {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.getManagedCourseById(tenantId, courseId);
  }

  @Get(':slug')
  getPublicCourse(
    @Param('slug') slug: string,
  ): Promise<PublicCourseDetailResult> {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.getPublicCourseBySlug(tenantId, slug);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  createCourse(
    @CurrentActor() actor: AuthenticatedActor,
    @Body(new ZodValidationPipe(CreateCourseSchema)) body: CreateCourseInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.createCourse(tenantId, actor.userId, body);
  }

  @Patch(':courseId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_UPDATE)
  updateCourse(
    @Param('courseId') courseId: string,
    @Body(new ZodValidationPipe(UpdateCourseSchema)) body: UpdateCourseInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.updateCourse(tenantId, courseId, body);
  }

  @Post(':courseId/publish')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_PUBLISH)
  publishCourse(@Param('courseId') courseId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.publishCourse(tenantId, courseId);
  }

  @Post(':courseId/unpublish')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_PUBLISH)
  unpublishCourse(@Param('courseId') courseId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.unpublishCourse(tenantId, courseId);
  }

  @Post(':courseId/restore')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  restoreCourse(@Param('courseId') courseId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.restoreCourse(tenantId, courseId);
  }

  @Delete(':courseId/permanent')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  permanentlyDeleteCourse(@Param('courseId') courseId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.permanentlyDeleteCourse(tenantId, courseId);
  }

  @Delete(':courseId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  softDeleteCourse(@Param('courseId') courseId: string) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.softDeleteCourse(tenantId, courseId);
  }

  @Post(':courseId/modules')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  addModule(
    @Param('courseId') courseId: string,
    @Body(new ZodValidationPipe(CreateModuleSchema)) body: CreateModuleInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.addModule(tenantId, courseId, body);
  }

  @Patch(':courseId/modules/:moduleId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_UPDATE)
  updateModule(
    @Param('courseId') courseId: string,
    @Param('moduleId') moduleId: string,
    @Body(new ZodValidationPipe(CreateModuleSchema.partial()))
    body: Partial<CreateModuleInput>,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.updateModule(tenantId, courseId, moduleId, body);
  }

  @Delete(':courseId/modules/:moduleId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  deleteModule(
    @Param('courseId') courseId: string,
    @Param('moduleId') moduleId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.deleteModule(tenantId, courseId, moduleId);
  }

  @Post(':courseId/modules/:moduleId/lessons')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_CREATE)
  addLesson(
    @Param('courseId') courseId: string,
    @Param('moduleId') moduleId: string,
    @Body(new ZodValidationPipe(CreateLessonSchema)) body: CreateLessonInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.addLesson(tenantId, courseId, moduleId, body);
  }

  @Patch(':courseId/lessons/:lessonId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_UPDATE)
  updateLesson(
    @Param('courseId') courseId: string,
    @Param('lessonId') lessonId: string,
    @Body(new ZodValidationPipe(CreateLessonSchema.partial()))
    body: Partial<CreateLessonInput>,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.updateLesson(tenantId, courseId, lessonId, body);
  }

  @Delete(':courseId/lessons/:lessonId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_DELETE)
  deleteLesson(
    @Param('courseId') courseId: string,
    @Param('lessonId') lessonId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.deleteLesson(tenantId, courseId, lessonId);
  }

  @Put(':courseId/modules/reorder')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_UPDATE)
  reorderModules(
    @Param('courseId') courseId: string,
    @Body(new ZodValidationPipe(ReorderCurriculumSchema))
    body: ReorderCurriculumInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.reorderModules(
      tenantId,
      courseId,
      body.orderedIds,
    );
  }

  @Put(':courseId/modules/:moduleId/lessons/reorder')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.COURSE_UPDATE)
  reorderLessons(
    @Param('courseId') courseId: string,
    @Param('moduleId') moduleId: string,
    @Body(new ZodValidationPipe(ReorderCurriculumSchema))
    body: ReorderCurriculumInput,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.courseService.reorderLessons(
      tenantId,
      courseId,
      moduleId,
      body.orderedIds,
    );
  }
}
