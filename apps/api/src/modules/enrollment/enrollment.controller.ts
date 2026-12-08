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
  AuthenticatedActor,
  LessonProgressStatus,
  Permission,
} from '@openlms/types';
import { z } from 'zod';
import {
  JwtAuthGuard,
  OptionalJwtAuthGuard,
} from 'src/modules/auth/strategy/authGard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { CurrentActor } from 'src/modules/common/decorators/current-actor.decorator';
import { RequirePermissions } from 'src/modules/common/decorators/permission.decorator';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { ZodValidationPipe } from 'src/validation/zod-validation.pipe';
import {
  EnrollmentService,
  ProtectedLessonAccessResult,
} from './enrollment.service';

const UpdateProgressSchema = z.object({
  status: z.enum(LessonProgressStatus).optional(),
  watchPositionSeconds: z.number().min(0).optional(),
  quizScore: z.number().min(0).max(100).optional(),
  assignmentSubmissionUrl: z.string().trim().max(500).optional(),
  codeSubmission: z.string().max(40000).optional(),
  codeLanguage: z.string().trim().max(32).optional(),
  passedTestCount: z.number().int().min(0).optional(),
  totalTestCount: z.number().int().min(0).optional(),
});

@ApiTags('Enrollments')
@Controller('enrollments')
@UseGuards(TenantGuard)
export class EnrollmentController {
  constructor(
    private readonly enrollmentService: EnrollmentService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('my')
  @UseGuards(JwtAuthGuard)
  listMyEnrollments(@CurrentActor() actor: AuthenticatedActor) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.listMyEnrollments(tenantId, actor.userId);
  }

  @Post('courses/:courseId')
  @UseGuards(JwtAuthGuard)
  enrollInCourse(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('courseId') courseId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.enrollInFreeCourse(
      tenantId,
      actor.userId,
      courseId,
    );
  }

  @Post('courses/:courseId/users/:userId')
  @UseGuards(JwtAuthGuard, PermissionGuard)
  @RequirePermissions(Permission.ENROLLMENT_MANAGE)
  enrollUserByAdmin(
    @Param('courseId') courseId: string,
    @Param('userId') userId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.enrollUserByAdmin(tenantId, courseId, userId);
  }

  @Get('courses/:courseId/progress')
  @UseGuards(JwtAuthGuard)
  getCourseProgress(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('courseId') courseId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.getCourseProgress(
      tenantId,
      actor.userId,
      courseId,
    );
  }

  @Get('courses/:courseId/lessons/:lessonId/access')
  @UseGuards(OptionalJwtAuthGuard)
  getLessonAccess(
    @CurrentActor() actor: AuthenticatedActor | null,
    @Param('courseId') courseId: string,
    @Param('lessonId') lessonId: string,
    @Query('preview') preview?: string,
  ): Promise<ProtectedLessonAccessResult> {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.getProtectedLessonAccess(
      tenantId,
      actor,
      courseId,
      lessonId,
      preview === 'studio',
    );
  }

  @Put('courses/:courseId/lessons/:lessonId/progress')
  @UseGuards(JwtAuthGuard)
  updateLessonProgress(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('courseId') courseId: string,
    @Param('lessonId') lessonId: string,
    @Body(new ZodValidationPipe(UpdateProgressSchema))
    body: z.infer<typeof UpdateProgressSchema>,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.updateLessonProgress(
      tenantId,
      actor.userId,
      courseId,
      lessonId,
      body,
    );
  }
}
