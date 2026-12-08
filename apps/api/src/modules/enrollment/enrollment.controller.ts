import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedActor,
  LessonProgressStatus,
  Permission,
} from '@openlms/types';
import { z } from 'zod';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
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
});

@ApiTags('Enrollments')
@Controller('enrollments')
@UseGuards(JwtAuthGuard, TenantGuard)
export class EnrollmentController {
  constructor(
    private readonly enrollmentService: EnrollmentService,
    private readonly requestContext: RequestContext,
  ) {}

  @Get('my')
  listMyEnrollments(@CurrentActor() actor: AuthenticatedActor) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.listMyEnrollments(tenantId, actor.userId);
  }

  @Post('courses/:courseId')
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
  @UseGuards(PermissionGuard)
  @RequirePermissions(Permission.ENROLLMENT_MANAGE)
  enrollUserByAdmin(
    @Param('courseId') courseId: string,
    @Param('userId') userId: string,
  ) {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.enrollUserByAdmin(tenantId, courseId, userId);
  }

  @Get('courses/:courseId/progress')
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
  getLessonAccess(
    @CurrentActor() actor: AuthenticatedActor,
    @Param('courseId') courseId: string,
    @Param('lessonId') lessonId: string,
  ): Promise<ProtectedLessonAccessResult> {
    const tenantId = this.requestContext.get('tenantId')!;
    return this.enrollmentService.getProtectedLessonAccess(
      tenantId,
      actor,
      courseId,
      lessonId,
    );
  }

  @Put('courses/:courseId/lessons/:lessonId/progress')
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
