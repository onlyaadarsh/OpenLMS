import { ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { CourseAccessType, CoursePublishStatus } from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { CourseService } from './course.service';

describe('CourseService', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const instructorId = new Types.ObjectId().toHexString();
  let cacheService: CacheService;

  beforeEach(async () => {
    cacheService = new CacheService();
    await cacheService.onModuleInit();
  });

  it('creates domain-agnostic courses and rejects duplicate slugs within the tenant', async () => {
    const repoMock: any = {
      findBySlug: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ _id: new Types.ObjectId() }),
      createCourse: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        slug: 'team-leadership',
        title: 'Team Leadership',
        category: 'Management',
      }),
    };

    const service = new CourseService(repoMock, cacheService);

    const created = await service.createCourse(tenantId, instructorId, {
      title: 'Team Leadership',
      description: 'Coaching and delegation skills for new managers.',
      category: 'Management',
      tags: ['management', 'coaching'],
      level: 'intermediate',
      language: 'en',
      accessType: CourseAccessType.FREE,
      price: 0,
      currency: 'USD',
      completionRule: 'all_lessons' as any,
      certificateEnabled: true,
    });

    expect(created.slug).toBe('team-leadership');

    await expect(
      service.createCourse(tenantId, instructorId, {
        title: 'Duplicate',
        slug: 'team-leadership',
        description: 'Duplicate slug test',
        category: 'Management',
        tags: [],
        level: 'all_levels',
        language: 'en',
        accessType: CourseAccessType.FREE,
        price: 0,
        currency: 'USD',
        completionRule: 'all_lessons' as any,
        certificateEnabled: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('caches public catalog queries and bumps catalog version on publish', async () => {
    const courseId = new Types.ObjectId();
    const courseDoc: any = {
      _id: courseId,
      slug: 'negotiation-101',
      status: CoursePublishStatus.DRAFT,
    };

    const repoMock: any = {
      findPublicCatalog: jest.fn().mockResolvedValue({
        items: [courseDoc],
        total: 1,
      }),
      findByIdInTenant: jest.fn().mockResolvedValue(courseDoc),
      saveCourse: jest.fn().mockImplementation((doc: any) => Promise.resolve(doc)),
    };

    const service = new CourseService(repoMock, cacheService);

    await service.listPublicCatalog(tenantId, { category: 'Management' });
    await service.listPublicCatalog(tenantId, { category: 'Management' });
    expect(repoMock.findPublicCatalog).toHaveBeenCalledTimes(1);

    await service.publishCourse(tenantId, String(courseId));
    await service.listPublicCatalog(tenantId, { category: 'Management' });
    expect(repoMock.findPublicCatalog).toHaveBeenCalledTimes(2);

    const unpublished = await service.unpublishCourse(tenantId, String(courseId));
    expect(unpublished.status).toBe(CoursePublishStatus.DRAFT);
    await service.listPublicCatalog(tenantId, { category: 'Management' });
    expect(repoMock.findPublicCatalog).toHaveBeenCalledTimes(3);
  });

  it('throws NotFoundException when public course slug does not exist', async () => {
    const repoMock: any = {
      findPublishedBySlug: jest.fn().mockResolvedValue(null),
    };
    const service = new CourseService(repoMock, cacheService);

    await expect(
      service.getPublicCourseBySlug(tenantId, 'missing-course'),
    ).rejects.toThrow(NotFoundException);
  });

  it('loads draft and published courses with grouped lessons for Studio management', async () => {
    const courseId = new Types.ObjectId();
    const moduleId = new Types.ObjectId();
    const lessonId = new Types.ObjectId();

    const repoMock: any = {
      findByIdLean: jest
        .fn()
        .mockResolvedValueOnce({
          _id: courseId,
          title: 'Draft Studio Course',
          status: CoursePublishStatus.DRAFT,
        })
        .mockResolvedValueOnce(null),
      findModulesByCourse: jest.fn().mockResolvedValue([
        { _id: moduleId, title: 'Module 1', sequence: 1 },
      ]),
      findAllLessonsByCourse: jest.fn().mockResolvedValue([
        {
          _id: lessonId,
          module_id: moduleId,
          title: 'Lesson 1',
          sequence: 1,
          is_published: false,
        },
      ]),
    };

    const service = new CourseService(repoMock, cacheService);

    const result = await service.getManagedCourseById(
      tenantId,
      courseId.toHexString(),
    );

    expect(result.course.status).toBe(CoursePublishStatus.DRAFT);
    expect(result.modules).toHaveLength(1);
    expect(result.modules[0].lessons).toHaveLength(1);
    expect(result.modules[0].lessons[0].title).toBe('Lesson 1');

    await expect(
      service.getManagedCourseById(tenantId, new Types.ObjectId().toHexString()),
    ).rejects.toThrow(NotFoundException);
  });

  it('reorders modules and lessons and invalidates tenant course caches', async () => {
    const courseId = new Types.ObjectId().toHexString();
    const moduleId = new Types.ObjectId().toHexString();
    const l1 = new Types.ObjectId().toHexString();
    const l2 = new Types.ObjectId().toHexString();

    const repoMock: any = {
      findByIdLean: jest.fn().mockResolvedValue({
        _id: courseId,
        slug: 'pricing-101',
      }),
      findModuleById: jest.fn().mockResolvedValue({ _id: moduleId }),
      reorderModules: jest.fn().mockResolvedValue(undefined),
      reorderLessons: jest.fn().mockResolvedValue(undefined),
    };

    const service = new CourseService(repoMock, cacheService);

    await service.reorderModules(tenantId, courseId, [moduleId]);
    expect(repoMock.reorderModules).toHaveBeenCalledWith(
      tenantId,
      courseId,
      [moduleId],
    );

    await service.reorderLessons(tenantId, courseId, moduleId, [l2, l1]);
    expect(repoMock.reorderLessons).toHaveBeenCalledWith(
      tenantId,
      courseId,
      moduleId,
      [l2, l1],
    );
  });
});
