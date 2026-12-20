import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  CoursePublishStatus,
  CreateCourseInput,
  CreateLessonInput,
  CreateModuleInput,
  getPlanEntitlements,
  UpdateCourseInput,
} from '@openlms/types';
import { AiIndexerService } from 'src/modules/ai/service/ai-indexer.service';
import { CacheService } from 'src/modules/cache/cache.service';
import { PlanCatalogService } from 'src/modules/platform-plans/plan-catalog.service';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { CourseRepository } from '../repository/course.repository';

export interface CatalogQueryFilters {
  category?: string;
  search?: string;
  accessType?: string;
  page?: number;
  limit?: number;
}

export interface PublicCourseDetailResult {
  course: Record<string, any>;
  modules: Array<Record<string, any> & { lessons: Array<Record<string, any>> }>;
}

const CATALOG_TTL_SECONDS = 120;
const COURSE_DETAIL_TTL_SECONDS = 300;

@Injectable()
export class CourseService {
  constructor(
    private readonly courseRepository: CourseRepository,
    private readonly cacheService: CacheService,
    @Optional()
    @Inject(forwardRef(() => AiIndexerService))
    private readonly aiIndexerService?: AiIndexerService,
    @Optional()
    private readonly tenantRepository?: TenantRepository,
    @Optional()
    private readonly planCatalogService?: PlanCatalogService,
  ) {}

  private slugify(text: string): string {
    return (
      text
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100) || 'course'
    );
  }

  private async getCatalogVersion(tenantId: string): Promise<number> {
    const version = await this.cacheService.get<number>(
      `courses:ver:${tenantId}`,
    );
    return version ?? 1;
  }

  private async invalidateTenantCourseCaches(
    tenantId: string,
    slug?: string,
  ): Promise<void> {
    const currentVersion = await this.getCatalogVersion(tenantId);
    await this.cacheService.set(
      `courses:ver:${tenantId}`,
      currentVersion + 1,
      86400,
    );
    if (slug) {
      await this.cacheService.del(`courses:detail:${tenantId}:${slug}`);
    }
  }

  private async resolveUniqueSlug(
    tenantId: string,
    desiredSlug: string,
  ): Promise<string> {
    const base = this.slugify(desiredSlug);
    const existing = await this.courseRepository.findBySlug(tenantId, base);
    if (!existing) return base;
    return `${base}-${Date.now().toString(36)}`;
  }

  private async assertCourseCreateCapacity(tenantId: string): Promise<void> {
    const rawFlag = process.env.SAAS_PLANS_ENABLED;
    const saasPlansEnabled =
      rawFlag !== undefined && rawFlag !== ''
        ? rawFlag.toLowerCase() === 'true'
        : process.env.NODE_ENV === 'test';

    if (
      saasPlansEnabled &&
      this.tenantRepository &&
      typeof this.courseRepository.countByTenant === 'function'
    ) {
      const tenant = await this.tenantRepository.findByIdLean(tenantId);
      const entitlements = this.planCatalogService
        ? await this.planCatalogService.getPlanEntitlements(tenant?.plan)
        : getPlanEntitlements(tenant?.plan);
      if (entitlements.maxCourses !== null) {
        const currentCount = await this.courseRepository.countByTenant(tenantId);
        if (currentCount >= entitlements.maxCourses) {
          throw new ForbiddenException({
            message: `Course limit reached (${currentCount}/${entitlements.maxCourses}) on the ${entitlements.label} plan. Upgrade your plan to create more courses.`,
            code: 'PLAN_LIMIT_REACHED',
            limitType: 'courses',
            plan: entitlements.plan,
            currentCount,
            maxAllowed: entitlements.maxCourses,
          });
        }
      }
    }
  }

  private async assertCoursePublishCapacity(
    tenantId: string,
    courseId: string,
  ): Promise<void> {
    const rawFlag = process.env.SAAS_PLANS_ENABLED;
    const saasPlansEnabled =
      rawFlag !== undefined && rawFlag !== ''
        ? rawFlag.toLowerCase() === 'true'
        : process.env.NODE_ENV === 'test';
    if (
      !saasPlansEnabled ||
      !this.tenantRepository ||
      typeof this.courseRepository.countByTenant !== 'function'
    ) {
      return;
    }

    const [tenant, course] = await Promise.all([
      this.tenantRepository.findByIdLean(tenantId),
      this.courseRepository.findByIdInTenant(tenantId, courseId),
    ]);
    if (!course) throw new NotFoundException('Course not found');
    if (course.status === CoursePublishStatus.PUBLISHED) return;

    const entitlements = this.planCatalogService
      ? await this.planCatalogService.getPlanEntitlements(tenant?.plan)
      : getPlanEntitlements(tenant?.plan);
    if (entitlements.maxCoursesPerAcademy === null) return;

    const currentCount = await this.courseRepository.countByTenant(tenantId);
    if (currentCount >= entitlements.maxCoursesPerAcademy) {
      throw new ForbiddenException({
        message: `Course limit reached (${currentCount}/${entitlements.maxCoursesPerAcademy}) on the ${entitlements.label} plan. Upgrade your plan to publish another course.`,
        code: 'PLAN_LIMIT_REACHED',
        limitType: 'courses',
        plan: entitlements.plan,
        currentCount,
        maxAllowed: entitlements.maxCoursesPerAcademy,
      });
    }
  }

  async createCourse(
    tenantId: string,
    instructorId: string,
    input: CreateCourseInput,
  ) {
    await this.assertCourseCreateCapacity(tenantId);

    const slug = input.slug
      ? input.slug
      : await this.resolveUniqueSlug(tenantId, input.title);

    if (input.slug) {
      const collision = await this.courseRepository.findBySlug(tenantId, slug);
      if (collision) {
        throw new ConflictException(`Course slug "${slug}" already exists`);
      }
    }

    const created = await this.courseRepository.createCourse({
      tenant_id: new Types.ObjectId(tenantId),
      slug,
      title: input.title,
      subtitle: input.subtitle,
      description: input.description,
      category: input.category,
      tags: input.tags,
      level: input.level,
      language: input.language,
      instructor_ids: [new Types.ObjectId(instructorId)],
      thumbnail_url: input.thumbnailUrl,
      promo_video_url: input.promoVideoUrl,
      access_type: input.accessType,
      price: input.price,
      currency: input.currency,
      currency_prices: input.currencyPrices ?? {},
      status: CoursePublishStatus.DRAFT,
      completion_rule: input.completionRule,
      certificate_enabled: input.certificateEnabled,
    });

    await this.invalidateTenantCourseCaches(tenantId, created.slug);
    return created;
  }

  async updateCourse(
    tenantId: string,
    courseId: string,
    input: UpdateCourseInput,
  ) {
    const course = await this.courseRepository.findByIdInTenant(
      tenantId,
      courseId,
    );

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const previousSlug = course.slug;
    if (input.title !== undefined) course.title = input.title;
    if (input.subtitle !== undefined) course.subtitle = input.subtitle;
    if (input.description !== undefined) course.description = input.description;
    if (input.category !== undefined) course.category = input.category;
    if (input.tags !== undefined) course.tags = input.tags;
    if (input.level !== undefined) course.level = input.level;
    if (input.language !== undefined) course.language = input.language;
    if (input.thumbnailUrl !== undefined) course.thumbnail_url = input.thumbnailUrl;
    if (input.promoVideoUrl !== undefined)
      course.promo_video_url = input.promoVideoUrl;
    if (input.accessType !== undefined) course.access_type = input.accessType;
    if (input.price !== undefined) course.price = input.price;
    if (input.currency !== undefined) course.currency = input.currency;
    if (input.currencyPrices !== undefined)
      course.currency_prices = input.currencyPrices;
    if (input.completionRule !== undefined)
      course.completion_rule = input.completionRule;
    if (input.certificateEnabled !== undefined)
      course.certificate_enabled = input.certificateEnabled;
    if (input.status !== undefined) course.status = input.status;

    if (input.slug && input.slug !== course.slug) {
      const collision = await this.courseRepository.findBySlug(
        tenantId,
        input.slug,
        course._id,
      );
      if (collision) {
        throw new ConflictException(`Course slug "${input.slug}" already exists`);
      }
      course.slug = input.slug;
    }

    const saved = await this.courseRepository.saveCourse(course);
    await this.invalidateTenantCourseCaches(tenantId, previousSlug);
    if (saved.slug !== previousSlug) {
      await this.invalidateTenantCourseCaches(tenantId, saved.slug);
    }
    return saved;
  }

  async publishCourse(tenantId: string, courseId: string) {
    await this.assertCoursePublishCapacity(tenantId, courseId);
    const published = await this.updateCourse(tenantId, courseId, {
      status: CoursePublishStatus.PUBLISHED,
    });
    if (this.aiIndexerService) {
      await this.aiIndexerService.indexCourse(tenantId, courseId).catch(() => {});
    }
    return published;
  }

  async unpublishCourse(tenantId: string, courseId: string) {
    return this.updateCourse(tenantId, courseId, {
      status: CoursePublishStatus.DRAFT,
    });
  }

  async listManagedCourses(tenantId: string) {
    return this.courseRepository.findManagedCourses(tenantId);
  }

  async listTrashedCourses(tenantId: string) {
    return this.courseRepository.findDeletedCourses(tenantId);
  }

  async softDeleteCourse(tenantId: string, courseId: string) {
    const deleted = await this.courseRepository.softDeleteCourse(
      tenantId,
      courseId,
    );
    if (!deleted) {
      throw new NotFoundException('Course not found');
    }
    await this.invalidateTenantCourseCaches(tenantId, deleted.slug);
    return {
      deleted: true,
      softDeleted: true,
      courseId: String(deleted._id),
      deletedAt: deleted.deleted_at,
    };
  }

  async restoreCourse(tenantId: string, courseId: string) {
    const existing = await this.courseRepository.findByIdLean(
      tenantId,
      courseId,
      true,
    );
    if (!existing) {
      throw new NotFoundException('Course not found');
    }
    if (!existing.deleted_at) {
      throw new BadRequestException('Course is not in Trash');
    }

    await this.assertCourseCreateCapacity(tenantId);

    const restored = await this.courseRepository.restoreCourse(
      tenantId,
      courseId,
    );
    if (!restored) {
      throw new NotFoundException('Course not found in Trash');
    }
    await this.invalidateTenantCourseCaches(tenantId, restored.slug);
    return restored;
  }

  async permanentlyDeleteCourse(tenantId: string, courseId: string) {
    const existing = await this.courseRepository.findByIdLean(
      tenantId,
      courseId,
      true,
    );
    if (!existing) {
      throw new NotFoundException('Course not found');
    }
    if (!existing.deleted_at) {
      throw new BadRequestException(
        'Move this program to Trash before permanently deleting it',
      );
    }

    const removed = await this.courseRepository.hardDeleteCourse(
      tenantId,
      courseId,
    );
    if (!removed) {
      throw new NotFoundException('Course not found');
    }
    await this.invalidateTenantCourseCaches(tenantId, String(removed.slug));
    return {
      deleted: true,
      permanent: true,
      courseId,
    };
  }

  async getManagedCourseById(
    tenantId: string,
    courseId: string,
  ): Promise<PublicCourseDetailResult> {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const [modules, lessons] = await Promise.all([
      this.courseRepository.findModulesByCourse(tenantId, courseId),
      this.courseRepository.findAllLessonsByCourse(tenantId, courseId),
    ]);

    const lessonsByModule = new Map<string, Array<Record<string, any>>>();
    for (const lesson of lessons) {
      const modId = String(lesson.module_id);
      const list = lessonsByModule.get(modId) ?? [];
      list.push(lesson);
      lessonsByModule.set(modId, list);
    }

    return {
      course,
      modules: modules.map((mod) => ({
        ...mod,
        lessons: lessonsByModule.get(String(mod._id)) ?? [],
      })),
    };
  }

  async listPublicCatalog(tenantId: string, filters: CatalogQueryFilters) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(filters.limit) || 12));
    const version = await this.getCatalogVersion(tenantId);
    const cacheKey = `courses:catalog:${tenantId}:v${version}:${JSON.stringify({
      category: filters.category || '',
      search: filters.search || '',
      accessType: filters.accessType || '',
      page,
      limit,
    })}`;

    return this.cacheService.getOrSet(cacheKey, CATALOG_TTL_SECONDS, async () => {
      const { items, total } = await this.courseRepository.findPublicCatalog(
        tenantId,
        {
          category: filters.category,
          search: filters.search,
          accessType: filters.accessType,
          page,
          limit,
        },
      );

      return {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    });
  }

  async getPublicCourseBySlug(
    tenantId: string,
    slug: string,
  ): Promise<PublicCourseDetailResult> {
    const cacheKey = `courses:detail:${tenantId}:${slug.toLowerCase()}`;
    const result = await this.cacheService.getOrSet<PublicCourseDetailResult>(
      cacheKey,
      COURSE_DETAIL_TTL_SECONDS,
      async () => {
        const course = await this.courseRepository.findPublishedBySlug(
          tenantId,
          slug,
        );
        if (!course) return null;

        const courseId = String(course._id);
        const [modules, lessons] = await Promise.all([
          this.courseRepository.findModulesByCourse(tenantId, courseId),
          this.courseRepository.findPublicLessonsByCourse(tenantId, courseId),
        ]);

        const lessonsByModule = new Map<string, Array<Record<string, any>>>();
        for (const lesson of lessons) {
          const modId = String(lesson.module_id);
          const list = lessonsByModule.get(modId) ?? [];
          list.push(lesson);
          lessonsByModule.set(modId, list);
        }

        return {
          course,
          modules: modules.map((mod) => ({
            ...mod,
            lessons: lessonsByModule.get(String(mod._id)) ?? [],
          })),
        };
      },
    );

    if (!result) {
      throw new NotFoundException('Course not found');
    }

    return result;
  }

  async addModule(tenantId: string, courseId: string, input: CreateModuleInput) {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const sequence =
      input.sequence ??
      (await this.courseRepository.countModulesByCourse(tenantId, courseId));

    const mod = await this.courseRepository.createModule({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      title: input.title,
      description: input.description,
      sequence,
      status: input.status,
      drip_days: input.dripDays,
      is_free_preview: input.isFreePreview,
    });

    await this.invalidateTenantCourseCaches(tenantId, course.slug);
    return mod;
  }

  async updateModule(
    tenantId: string,
    courseId: string,
    moduleId: string,
    input: Partial<CreateModuleInput>,
  ) {
    const updated = await this.courseRepository.updateModule(
      tenantId,
      courseId,
      moduleId,
      input,
    );

    if (!updated) {
      throw new NotFoundException('Module not found');
    }

    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    await this.invalidateTenantCourseCaches(tenantId, course?.slug);
    return updated;
  }

  async deleteModule(tenantId: string, courseId: string, moduleId: string) {
    const deleted = await this.courseRepository.deleteModuleAndLessons(
      tenantId,
      courseId,
      moduleId,
    );

    if (!deleted) {
      throw new NotFoundException('Module not found');
    }

    const { slug } = await this.courseRepository.syncTotalLessons(
      tenantId,
      courseId,
    );
    await this.invalidateTenantCourseCaches(tenantId, slug);
    return { deleted: true };
  }

  async addLesson(
    tenantId: string,
    courseId: string,
    moduleId: string,
    input: CreateLessonInput,
  ) {
    const mod = await this.courseRepository.findModuleById(
      tenantId,
      courseId,
      moduleId,
    );

    if (!mod) {
      throw new NotFoundException('Module not found in course');
    }

    const sequence =
      input.sequence ??
      (await this.courseRepository.countLessonsInModule(
        tenantId,
        courseId,
        moduleId,
      ));

    const lesson = await this.courseRepository.createLesson({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      module_id: new Types.ObjectId(moduleId),
      title: input.title,
      sequence,
      type: input.content.type,
      duration_seconds: input.durationSeconds,
      is_preview: input.isPreview,
      is_mandatory: input.isMandatory,
      content: input.content,
      resources: input.resources,
    });

    const { slug } = await this.courseRepository.syncTotalLessons(
      tenantId,
      courseId,
    );
    await this.invalidateTenantCourseCaches(tenantId, slug);
    if (this.aiIndexerService) {
      await this.aiIndexerService
        .indexLesson(tenantId, courseId, lesson as any)
        .catch(() => {});
    }
    return lesson;
  }

  async updateLesson(
    tenantId: string,
    courseId: string,
    lessonId: string,
    input: Partial<CreateLessonInput>,
  ) {
    const fields: Record<string, any> = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.sequence !== undefined ? { sequence: input.sequence } : {}),
      ...(input.durationSeconds !== undefined
        ? { duration_seconds: input.durationSeconds }
        : {}),
      ...(input.isPreview !== undefined ? { is_preview: input.isPreview } : {}),
      ...(input.isMandatory !== undefined
        ? { is_mandatory: input.isMandatory }
        : {}),
      ...(input.content !== undefined
        ? { content: input.content, type: input.content.type }
        : {}),
      ...(input.resources !== undefined ? { resources: input.resources } : {}),
    };

    const updated = await this.courseRepository.updateLesson(
      tenantId,
      courseId,
      lessonId,
      fields,
    );

    if (!updated) {
      throw new NotFoundException('Lesson not found');
    }

    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    await this.invalidateTenantCourseCaches(tenantId, course?.slug);
    if (this.aiIndexerService) {
      await this.aiIndexerService
        .indexLesson(tenantId, courseId, updated as any)
        .catch(() => {});
    }
    return updated;
  }

  async deleteLesson(tenantId: string, courseId: string, lessonId: string) {
    const deleted = await this.courseRepository.deleteLesson(
      tenantId,
      courseId,
      lessonId,
    );

    if (!deleted) {
      throw new NotFoundException('Lesson not found');
    }

    const { slug } = await this.courseRepository.syncTotalLessons(
      tenantId,
      courseId,
    );
    await this.invalidateTenantCourseCaches(tenantId, slug);
    if (this.aiIndexerService) {
      await this.aiIndexerService
        .removeLessonChunks(tenantId, courseId, lessonId)
        .catch(() => {});
    }
    return { deleted: true };
  }

  async reorderModules(
    tenantId: string,
    courseId: string,
    orderedIds: string[],
  ) {
    const course = await this.courseRepository.findByIdLean(tenantId, courseId);
    if (!course) {
      throw new NotFoundException('Course not found');
    }
    await this.courseRepository.reorderModules(tenantId, courseId, orderedIds);
    await this.invalidateTenantCourseCaches(tenantId, course.slug);
    return { reordered: true };
  }

  async reorderLessons(
    tenantId: string,
    courseId: string,
    moduleId: string,
    orderedIds: string[],
  ) {
    const [course, mod] = await Promise.all([
      this.courseRepository.findByIdLean(tenantId, courseId),
      this.courseRepository.findModuleById(tenantId, courseId, moduleId),
    ]);
    if (!course || !mod) {
      throw new NotFoundException('Course or module not found');
    }
    await this.courseRepository.reorderLessons(
      tenantId,
      courseId,
      moduleId,
      orderedIds,
    );
    await this.invalidateTenantCourseCaches(tenantId, course.slug);
    return { reordered: true };
  }
}
