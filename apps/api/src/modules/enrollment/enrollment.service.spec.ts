import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  CompletionRule,
  CourseAccessType,
  CoursePublishStatus,
  EnrollmentStatus,
  LessonProgressStatus,
  LessonType,
  Permission,
  TenantRole,
} from '@openlms/types';
import { EnrollmentService } from './enrollment.service';

describe('EnrollmentService', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();
  const courseId = new Types.ObjectId().toHexString();
  const moduleId = new Types.ObjectId().toHexString();
  const lessonId = new Types.ObjectId().toHexString();

  it('blocks free self-enrollment on PAID and INVITE_ONLY courses', async () => {
    const courseRepoMock: any = {
      findByIdLean: jest
        .fn()
        .mockResolvedValueOnce({
          _id: courseId,
          status: CoursePublishStatus.PUBLISHED,
          access_type: CourseAccessType.PAID,
        })
        .mockResolvedValueOnce({
          _id: courseId,
          status: CoursePublishStatus.PUBLISHED,
          access_type: CourseAccessType.INVITE_ONLY,
        }),
    };

    const service = new EnrollmentService(
      {} as any,
      courseRepoMock,
      {} as any,
    );

    await expect(
      service.enrollInFreeCourse(tenantId, userId, courseId),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.enrollInFreeCourse(tenantId, userId, courseId),
    ).rejects.toThrow(ForbiddenException);
  });

  it('denies non-enrolled access to private lessons and returns signed media URLs for enrolled learners', async () => {
    const lessonDoc = {
      _id: lessonId,
      tenant_id: tenantId,
      course_id: courseId,
      module_id: moduleId,
      title: 'Lesson 1',
      sequence: 0,
      duration_seconds: 120,
      is_preview: false,
      is_mandatory: true,
      type: LessonType.VIDEO,
      content: {
        type: LessonType.VIDEO,
        assetKey: 'tenants/t1/videos/lesson.mp4',
      },
      resources: [
        {
          title: 'Workbook',
          kind: 'downloadable',
          urlOrKey: 'tenants/t1/docs/workbook.pdf',
        },
      ],
    };

    const courseRepoMock: any = {
      findLessonById: jest.fn().mockResolvedValue(lessonDoc),
      findModuleById: jest.fn().mockResolvedValue({
        _id: moduleId,
        is_free_preview: false,
      }),
    };
    const enrollmentRepoMock: any = {
      findActiveEnrollment: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          _id: new Types.ObjectId(),
          status: EnrollmentStatus.ACTIVE,
        }),
      touchLastAccessed: jest.fn().mockResolvedValue(undefined),
    };
    const storageMock: any = {
      getSignedDownloadUrl: jest
        .fn()
        .mockImplementation(({ key }: { key: string }) =>
          Promise.resolve(`https://signed.cdn/${key}`),
        ),
    };

    const service = new EnrollmentService(
      enrollmentRepoMock,
      courseRepoMock,
      storageMock,
    );

    const learnerActor: any = {
      userId,
      email: 'learner@example.com',
      isSuperAdmin: false,
      roles: [TenantRole.LEARNER],
      permissions: [],
    };

    await expect(
      service.getProtectedLessonAccess(tenantId, learnerActor, courseId, lessonId),
    ).rejects.toThrow(ForbiddenException);

    const granted = await service.getProtectedLessonAccess(
      tenantId,
      learnerActor,
      courseId,
      lessonId,
    );
    expect(granted.content.signedUrl).toBe(
      'https://signed.cdn/tenants/t1/videos/lesson.mp4',
    );
    expect(granted.resources[0].signedUrl).toBe(
      'https://signed.cdn/tenants/t1/docs/workbook.pdf',
    );
  });

  it('recalculates progress percentage and marks enrollment completed at 100%', async () => {
    const enrollmentDoc: any = {
      _id: new Types.ObjectId(),
      status: EnrollmentStatus.ACTIVE,
      progress_percent: 0,
      completed_lessons_count: 0,
    };

    const enrollmentRepoMock: any = {
      findActiveEnrollment: jest.fn().mockResolvedValue(enrollmentDoc),
      upsertLessonProgress: jest.fn().mockResolvedValue({
        status: LessonProgressStatus.COMPLETED,
      }),
      countCompletedLessons: jest.fn().mockResolvedValue(2),
      saveEnrollment: jest.fn().mockImplementation((doc: any) => Promise.resolve(doc)),
    };
    const courseRepoMock: any = {
      findLessonById: jest.fn().mockResolvedValue({ _id: lessonId }),
      findByIdLean: jest.fn().mockResolvedValue({
        _id: courseId,
        completion_rule: CompletionRule.ALL_LESSONS,
      }),
      countCourseLessons: jest.fn().mockResolvedValue(2),
    };

    const service = new EnrollmentService(
      enrollmentRepoMock,
      courseRepoMock,
      {} as any,
    );

    const result = await service.updateLessonProgress(
      tenantId,
      userId,
      courseId,
      lessonId,
      { status: LessonProgressStatus.COMPLETED },
    );

    expect(result.enrollment.progress_percent).toBe(100);
    expect(result.enrollment.status).toBe(EnrollmentStatus.COMPLETED);
    expect(result.enrollment.completed_at).toBeInstanceOf(Date);
  });

  it('allows guest preview for free-preview chapters/lessons while locking paid lessons', async () => {
    const courseRepoMock: any = {
      findByIdLean: jest.fn().mockResolvedValue({
        _id: courseId,
        status: 'published',
        access_type: CourseAccessType.PAID,
        price: 99,
      }),
      findLessonById: jest
        .fn()
        .mockResolvedValueOnce({
          _id: lessonId,
          tenant_id: tenantId,
          course_id: courseId,
          module_id: 'm-free',
          title: 'Chapter 1 Free Intro',
          sequence: 1,
          type: 'article',
          duration_seconds: 60,
          is_preview: false,
          is_mandatory: true,
          content: { bodyMarkdown: 'Welcome!' },
          resources: [],
        })
        .mockResolvedValue({
          _id: 'l-paid',
          tenant_id: tenantId,
          course_id: courseId,
          module_id: 'm-paid',
          title: 'Paid Lesson',
          sequence: 2,
          type: 'article',
          duration_seconds: 120,
          is_preview: false,
          is_mandatory: true,
          content: { bodyMarkdown: 'Secret paid content' },
          resources: [],
        }),
      findModuleById: jest
        .fn()
        .mockResolvedValueOnce({ _id: 'm-free', is_free_preview: true })
        .mockResolvedValue({ _id: 'm-paid', is_free_preview: false }),
    };
    const enrollmentRepoMock: any = {
      findActiveEnrollment: jest.fn().mockResolvedValue(null),
    };

    const service = new EnrollmentService(
      enrollmentRepoMock,
      courseRepoMock,
      {} as any,
    );

    const preview = await service.getProtectedLessonAccess(
      tenantId,
      null,
      courseId,
      lessonId,
    );
    expect(preview.title).toBe('Chapter 1 Free Intro');

    await expect(
      service.getProtectedLessonAccess(tenantId, null, courseId, 'l-paid'),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      service.getProtectedLessonAccess(
        tenantId,
        {
          userId,
          email: 'buyer@example.com',
          isSuperAdmin: false,
          roles: [TenantRole.LEARNER],
          permissions: [],
        } as any,
        courseId,
        'l-paid',
      ),
    ).rejects.toThrow(ForbiddenException);

    const adminActor: any = {
      userId,
      email: 'owner@example.com',
      isSuperAdmin: false,
      roles: [TenantRole.TENANT_OWNER],
      permissions: [Permission.COURSE_UPDATE],
    };

    // Without studioPreview, even admin on a live paid storefront hits the paywall unless enrolled
    await expect(
      service.getProtectedLessonAccess(tenantId, adminActor, courseId, 'l-paid'),
    ).rejects.toThrow(ForbiddenException);

    // With explicit studioPreview from Studio, admin can QA paid lessons
    const studioView = await service.getProtectedLessonAccess(
      tenantId,
      adminActor,
      courseId,
      'l-paid',
      true,
    );
    expect(studioView.title).toBe('Paid Lesson');
  });

  it('attaches signed HLS stream URLs for ready VideoAssets on video lessons and rich video blocks', async () => {
    const richLesson: any = {
      _id: lessonId,
      tenant_id: tenantId,
      course_id: courseId,
      module_id: moduleId,
      title: 'HLS Video Lecture',
      sequence: 0,
      duration_seconds: 180,
      is_preview: true,
      is_mandatory: true,
      type: LessonType.RICH,
      content: {
        type: LessonType.RICH,
        blocks: [
          {
            id: 'vid-block-1',
            kind: 'video',
            title: 'Pricing Walkthrough',
            videoAssetId: 'vid-asset-1',
          },
        ],
      },
      resources: [],
    };

    const courseRepoMock: any = {
      findByIdLean: jest.fn().mockResolvedValue({
        _id: courseId,
        status: CoursePublishStatus.PUBLISHED,
        access_type: CourseAccessType.PAID,
      }),
      findLessonById: jest.fn().mockResolvedValue(richLesson),
      findModuleById: jest.fn().mockResolvedValue({
        _id: moduleId,
        is_free_preview: true,
      }),
    };
    const videoRepoMock: any = {
      findManyByIdsLean: jest.fn().mockResolvedValue([
        {
          _id: 'vid-asset-1',
          tenant_id: tenantId,
          status: 'ready',
          hls_master_key: 'tenants/t1/videos/vid-asset-1/hls/v1/master.m3u8',
          poster_key: 'tenants/t1/videos/vid-asset-1/hls/v1/poster.webp',
        },
      ]),
    };
    const hlsDeliveryMock: any = {
      buildPlaybackDescriptor: jest.fn().mockResolvedValue({
        videoAssetId: 'vid-asset-1',
        playbackStatus: 'ready',
        hlsStreamUrl: '/api/v1/videos/vid-asset-1/hls/master.m3u8?pt=signed',
        posterSignedUrl: 'https://cdn.example.com/poster.webp',
      }),
    };

    const service = new EnrollmentService(
      {} as any,
      courseRepoMock,
      {} as any,
      undefined,
      undefined,
      videoRepoMock,
      hlsDeliveryMock,
    );

    const granted = await service.getProtectedLessonAccess(
      tenantId,
      null,
      courseId,
      lessonId,
    );

    expect(granted.content.blocks[0].hlsStreamUrl).toBe(
      '/api/v1/videos/vid-asset-1/hls/master.m3u8?pt=signed',
    );
    expect(granted.content.blocks[0].posterSignedUrl).toBe(
      'https://cdn.example.com/poster.webp',
    );
  });

  it('delegates listMyEnrollments filtering directly to the repository DB layer', async () => {
    const dbRows = [
      {
        _id: 'enr-1',
        status: EnrollmentStatus.ACTIVE,
        course_id: {
          _id: 'c-pub',
          title: 'Published Course',
          status: CoursePublishStatus.PUBLISHED,
        },
      },
      {
        _id: 'enr-2',
        status: EnrollmentStatus.COMPLETED,
        course_id: {
          _id: 'c-completed-draft',
          title: 'Completed Private Course',
          status: CoursePublishStatus.DRAFT,
        },
      },
    ];
    const enrollmentRepoMock: any = {
      findUserEnrollmentsWithCourse: jest.fn().mockResolvedValue(dbRows),
    };

    const service = new EnrollmentService(
      enrollmentRepoMock,
      {} as any,
      {} as any,
    );

    const list = await service.listMyEnrollments(tenantId, 'user-1');
    expect(enrollmentRepoMock.findUserEnrollmentsWithCourse).toHaveBeenCalledWith(
      tenantId,
      'user-1',
    );
    expect(list).toBe(dbRows);
  });
});
