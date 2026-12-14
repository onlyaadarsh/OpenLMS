import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  AuthenticatedActor,
  CompletionRule,
  CourseAccessType,
  CoursePublishStatus,
  EnrollmentStatus,
  LessonProgressStatus,
  Permission,
  WebhookEventType,
} from '@openlms/types';
import { CertificateService } from 'src/modules/certificate/certificate.service';
import { StorageAdapter } from 'src/modules/common/service/Storage/interface/StorageAdapter';
import { CourseRepository } from 'src/modules/course/repository/course.repository';
import { WebhookDispatcherService } from 'src/modules/integration/service/webhook-dispatcher.service';
import { VideoRepository } from 'src/modules/video/repository/video.repository';
import { HlsDeliveryService } from 'src/modules/video/service/hls-delivery.service';
import { EnrollmentRepository } from './repository/enrollment.repository';
import { EnrollmentDocument } from './schemas/enrollment.schema';

export interface UpdateLessonProgressInput {
  status?: LessonProgressStatus;
  watchPositionSeconds?: number;
  quizScore?: number;
  assignmentSubmissionUrl?: string;
  codeSubmission?: string;
  codeLanguage?: string;
  passedTestCount?: number;
  totalTestCount?: number;
}

export interface ProtectedLessonAccessResult {
  _id: unknown;
  tenant_id: unknown;
  course_id: unknown;
  module_id: unknown;
  title: string;
  sequence: number;
  type: string;
  duration_seconds: number;
  is_preview: boolean;
  is_mandatory: boolean;
  content: Record<string, any>;
  resources: Array<Record<string, any>>;
}

@Injectable()
export class EnrollmentService {
  constructor(
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly courseRepository: CourseRepository,
    @Inject(StorageAdapter) private readonly storage: StorageAdapter,
    @Optional()
    @Inject(forwardRef(() => CertificateService))
    private readonly certificateService?: CertificateService,
    @Optional()
    @Inject(forwardRef(() => WebhookDispatcherService))
    private readonly webhookDispatcher?: WebhookDispatcherService,
    @Optional()
    @Inject(forwardRef(() => VideoRepository))
    private readonly videoRepository?: VideoRepository,
    @Optional()
    @Inject(forwardRef(() => HlsDeliveryService))
    private readonly hlsDelivery?: HlsDeliveryService,
  ) {}

  async enrollInFreeCourse(tenantId: string, userId: string, courseId: string) {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);

    if (!course || course.status !== CoursePublishStatus.PUBLISHED) {
      throw new NotFoundException('Published course not found');
    }

    if (course.access_type === CourseAccessType.PAID) {
      throw new BadRequestException(
        'Paid courses must be enrolled through checkout',
      );
    }

    if (course.access_type === CourseAccessType.INVITE_ONLY) {
      throw new ForbiddenException(
        'This course requires an administrator invitation',
      );
    }

    return this.createOrGetEnrollment(tenantId, courseId, userId);
  }

  async enrollUserByAdmin(
    tenantId: string,
    courseId: string,
    targetUserId: string,
    orderId?: string,
  ) {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return this.createOrGetEnrollment(tenantId, courseId, targetUserId, orderId);
  }

  private async createOrGetEnrollment(
    tenantId: string,
    courseId: string,
    userId: string,
    orderId?: string,
  ): Promise<EnrollmentDocument> {
    const existing = await this.enrollmentRepository.findEnrollment(
      tenantId,
      courseId,
      userId,
    );

    if (existing) {
      if (existing.status === EnrollmentStatus.REVOKED) {
        existing.status = EnrollmentStatus.ACTIVE;
        await this.enrollmentRepository.saveEnrollment(existing);
      }
      return existing;
    }

    const created = await this.enrollmentRepository.createEnrollment({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      user_id: new Types.ObjectId(userId),
      status: EnrollmentStatus.ACTIVE,
      order_id: orderId ? new Types.ObjectId(orderId) : undefined,
      enrolled_at: new Date(),
    });

    await this.courseRepository.incrementEnrollments(tenantId, courseId, 1);
    if (this.webhookDispatcher) {
      this.webhookDispatcher
        .dispatchEvent(tenantId, WebhookEventType.ENROLLMENT_CREATED, {
          enrollmentId: String(created._id),
          courseId,
          userId,
          orderId,
          enrolledAt: created.enrolled_at?.toISOString?.() || new Date().toISOString(),
        })
        .catch(() => {});
    }
    return created;
  }

  async listMyEnrollments(tenantId: string, userId: string) {
    return this.enrollmentRepository.findUserEnrollmentsWithCourse(
      tenantId,
      userId,
    );
  }

  async getCourseProgress(tenantId: string, userId: string, courseId: string) {
    const enrollment = await this.enrollmentRepository.findEnrollmentLean(
      tenantId,
      courseId,
      userId,
    );

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found for this course');
    }

    const progress = await this.enrollmentRepository.findProgressByEnrollment(
      tenantId,
      enrollment._id as Types.ObjectId,
    );

    return { enrollment, progress };
  }

  async getProtectedLessonAccess(
    tenantId: string,
    actor: AuthenticatedActor | null | undefined,
    courseId: string,
    lessonId: string,
    studioPreview = false,
  ): Promise<ProtectedLessonAccessResult> {
    const coursePromise =
      typeof this.courseRepository.findByIdLean === 'function'
        ? this.courseRepository.findByIdLean(tenantId, courseId)
        : Promise.resolve(null);

    const [course, lesson] = await Promise.all([
      coursePromise,
      this.courseRepository.findLessonById(tenantId, courseId, lessonId),
    ]);

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    const mod = await this.courseRepository.findModuleById(
      tenantId,
      courseId,
      String(lesson.module_id),
    );

    const isInstructorOrAdmin = Boolean(
      actor &&
        (actor.isSuperAdmin ||
          actor.permissions.includes(Permission.COURSE_UPDATE) ||
          actor.permissions.includes(Permission.COURSE_CREATE)),
    );

    if (
      course &&
      !isInstructorOrAdmin &&
      course.status !== CoursePublishStatus.PUBLISHED
    ) {
      throw new ForbiddenException('This course is not published yet');
    }

    const isAuthorPreview =
      isInstructorOrAdmin &&
      (studioPreview ||
        Boolean(course && course.status !== CoursePublishStatus.PUBLISHED));

    const isPreview =
      Boolean(lesson.is_preview) || Boolean(mod?.is_free_preview);

    let hasAccess = actor
      ? isAuthorPreview || isPreview
      : Boolean(course && course.status === CoursePublishStatus.PUBLISHED && isPreview);

    let enrollment: EnrollmentDocument | null = null;
    if (!hasAccess) {
      if (!actor) {
        throw new UnauthorizedException(
          course?.access_type === CourseAccessType.PAID
            ? 'Sign in and purchase this course to unlock this lesson'
            : 'Sign in and enroll in this course to access this lesson',
        );
      }

      enrollment = await this.enrollmentRepository.findActiveEnrollment(
        tenantId,
        courseId,
        actor.userId,
      );
      hasAccess = Boolean(enrollment);
    }

    if (!hasAccess) {
      throw new ForbiddenException(
        course?.access_type === CourseAccessType.PAID
          ? 'Purchase this course to unlock this lesson'
          : 'Enroll in this course to access this lesson',
      );
    }

    const content: Record<string, any> = { ...lesson.content };
    if (content.assetKey) {
      content.signedUrl = await this.storage.getSignedDownloadUrl({
        key: content.assetKey,
        expiresInSeconds: 900,
      });
    }
    if (content.bannerImageKey) {
      content.bannerSignedUrl = await this.storage.getSignedDownloadUrl({
        key: content.bannerImageKey,
        expiresInSeconds: 900,
      });
    }
    if (Array.isArray(content.blocks) && content.blocks.length > 0) {
      content.blocks = await Promise.all(
        content.blocks.map(async (block: Record<string, any>) => {
          if (block && typeof block.assetKey === 'string' && block.assetKey) {
            const signedUrl = await this.storage.getSignedDownloadUrl({
              key: block.assetKey,
              expiresInSeconds: 900,
            });
            return { ...block, signedUrl };
          }
          return block;
        }),
      );
    }

    if (this.videoRepository && this.hlsDelivery) {
      const videoIds = new Set<string>();
      if (typeof content.videoAssetId === 'string' && content.videoAssetId) {
        videoIds.add(content.videoAssetId);
      }
      if (Array.isArray(content.blocks)) {
        for (const block of content.blocks) {
          if (
            block &&
            block.kind === 'video' &&
            typeof block.videoAssetId === 'string' &&
            block.videoAssetId
          ) {
            videoIds.add(block.videoAssetId);
          }
        }
      }

      if (videoIds.size > 0) {
        const docs = await this.videoRepository.findManyByIdsLean(
          tenantId,
          Array.from(videoIds),
        );
        const byId = new Map<string, Record<string, any>>();
        for (const doc of docs) {
          byId.set(String(doc._id), doc);
        }
        const viewerId = actor?.userId || `preview-${tenantId}`;

        if (
          typeof content.videoAssetId === 'string' &&
          byId.has(content.videoAssetId)
        ) {
          const playback = await this.hlsDelivery.buildPlaybackDescriptor({
            tenantId,
            video: byId.get(content.videoAssetId)!,
            actorId: viewerId,
            lessonId: String(lesson._id),
          });
          Object.assign(content, playback);
        }

        if (Array.isArray(content.blocks)) {
          content.blocks = await Promise.all(
            content.blocks.map(async (block: Record<string, any>) => {
              if (
                block &&
                block.kind === 'video' &&
                typeof block.videoAssetId === 'string' &&
                byId.has(block.videoAssetId)
              ) {
                const playback = await this.hlsDelivery.buildPlaybackDescriptor({
                  tenantId,
                  video: byId.get(block.videoAssetId)!,
                  actorId: viewerId,
                  lessonId: String(lesson._id),
                });
                return { ...block, ...playback };
              }
              return block;
            }),
          );
        }
      }
    }

    const signedResources = await Promise.all(
      ((lesson.resources as Array<Record<string, any>>) || []).map(
        async (resource) => {
          if (resource.kind === 'downloadable') {
            const signedUrl = await this.storage.getSignedDownloadUrl({
              key: resource.urlOrKey,
              expiresInSeconds: 900,
            });
            return { ...resource, signedUrl };
          }
          return resource;
        },
      ),
    );

    if (enrollment) {
      await this.enrollmentRepository.touchLastAccessed(enrollment._id);
    }

    return {
      _id: lesson._id,
      tenant_id: lesson.tenant_id,
      course_id: lesson.course_id,
      module_id: lesson.module_id,
      title: lesson.title,
      sequence: lesson.sequence,
      type: lesson.type,
      duration_seconds: lesson.duration_seconds,
      is_preview: lesson.is_preview,
      is_mandatory: lesson.is_mandatory,
      content,
      resources: signedResources,
    };
  }

  async updateLessonProgress(
    tenantId: string,
    userId: string,
    courseId: string,
    lessonId: string,
    input: UpdateLessonProgressInput,
  ) {
    const [enrollment, lesson, course] = await Promise.all([
      this.enrollmentRepository.findActiveEnrollment(
        tenantId,
        courseId,
        userId,
      ),
      this.courseRepository.findLessonById(tenantId, courseId, lessonId),
      this.courseRepository.findByIdLean(tenantId, courseId),
    ]);

    if (!enrollment) {
      throw new ForbiddenException('Active enrollment required to track progress');
    }
    if (!lesson || !course) {
      throw new NotFoundException('Lesson or course not found');
    }

    const nextStatus = input.status ?? LessonProgressStatus.IN_PROGRESS;
    const progress = await this.enrollmentRepository.upsertLessonProgress({
      tenantId,
      enrollmentId: enrollment._id,
      userId,
      courseId,
      lessonId,
      status: nextStatus,
      watchPositionSeconds: input.watchPositionSeconds,
      quizScore: input.quizScore,
      assignmentSubmissionUrl: input.assignmentSubmissionUrl,
      codeSubmission: input.codeSubmission,
      codeLanguage: input.codeLanguage,
      passedTestCount: input.passedTestCount,
      totalTestCount: input.totalTestCount,
    });

    const mandatoryLessonsCount =
      await this.courseRepository.countCourseLessons(tenantId, courseId, true);
    const denominator =
      mandatoryLessonsCount > 0
        ? mandatoryLessonsCount
        : Math.max(
            1,
            await this.courseRepository.countCourseLessons(
              tenantId,
              courseId,
              false,
            ),
          );

    const completedCount =
      await this.enrollmentRepository.countCompletedLessons(
        tenantId,
        enrollment._id,
      );

    const progressPercent = Math.min(
      100,
      Math.round((completedCount / denominator) * 100),
    );

    const completionThreshold =
      course.completion_rule === CompletionRule.PERCENTAGE ? 80 : 100;
    const courseCompleted = progressPercent >= completionThreshold;

    enrollment.completed_lessons_count = completedCount;
    enrollment.progress_percent = progressPercent;
    enrollment.last_accessed_at = new Date();
    const wasAlreadyCompleted =
      enrollment.status === EnrollmentStatus.COMPLETED;
    if (courseCompleted && !wasAlreadyCompleted) {
      enrollment.status = EnrollmentStatus.COMPLETED;
      enrollment.completed_at = new Date();
    }
    await this.enrollmentRepository.saveEnrollment(enrollment);

    if (courseCompleted && !wasAlreadyCompleted && this.webhookDispatcher) {
      this.webhookDispatcher
        .dispatchEvent(tenantId, WebhookEventType.COURSE_COMPLETED, {
          enrollmentId: String(enrollment._id),
          courseId,
          courseTitle: course.title,
          userId,
          progressPercent,
          completedAt: enrollment.completed_at?.toISOString() || new Date().toISOString(),
        })
        .catch(() => {});
    }

    if (
      courseCompleted &&
      course.certificate_enabled !== false &&
      this.certificateService
    ) {
      await this.certificateService
        .issueForCompletedEnrollment(tenantId, userId, courseId)
        .catch(() => undefined);
    }

    return { progress, enrollment };
  }

  async refreshVideoPlaybackUrl(params: {
    tenantId: string;
    actor?: AuthenticatedActor;
    videoId: string;
    courseId?: string;
    lessonId?: string;
    studioPreview?: boolean;
  }) {
    if (!this.videoRepository || !this.hlsDelivery) {
      throw new NotFoundException('Video streaming service is unavailable');
    }

    if (params.courseId && params.lessonId) {
      await this.getProtectedLessonAccess(
        params.tenantId,
        params.actor,
        params.courseId,
        params.lessonId,
        params.studioPreview,
      );
    } else {
      const canManage = Boolean(
        params.actor &&
          (params.actor.isSuperAdmin ||
            params.actor.permissions.includes(Permission.COURSE_CREATE) ||
            params.actor.permissions.includes(Permission.COURSE_UPDATE)),
      );
      if (!canManage) {
        throw new ForbiddenException(
          'Course lesson context or Studio access is required to stream video',
        );
      }
    }

    const video = await this.videoRepository.findByIdLean(
      params.tenantId,
      params.videoId,
    );
    if (!video) {
      throw new NotFoundException('Video asset not found');
    }

    return this.hlsDelivery.buildPlaybackDescriptor({
      tenantId: params.tenantId,
      video,
      actorId: params.actor?.userId || `preview-${params.tenantId}`,
      lessonId: params.lessonId,
    });
  }
}
