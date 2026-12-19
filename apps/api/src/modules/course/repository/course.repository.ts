import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CoursePublishStatus,
  CreateModuleInput,
  LessonContent,
  LessonResource,
  LessonType,
} from '@openlms/types';
import { Course, CourseDocument } from '../schema/course.schema';
import { Lesson, LessonDocument } from '../schema/lesson.schema';
import {
  CourseModuleDocument,
  CourseModuleRecord,
} from '../schema/module.schema';

export interface CourseCatalogQuery {
  category?: string;
  search?: string;
  accessType?: string;
  page: number;
  limit: number;
}

@Injectable()
export class CourseRepository {
  constructor(
    @InjectModel(Course.name)
    private readonly courseModel: Model<CourseDocument>,
    @InjectModel(CourseModuleRecord.name)
    private readonly moduleModel: Model<CourseModuleDocument>,
    @InjectModel(Lesson.name)
    private readonly lessonModel: Model<LessonDocument>,
  ) {}

  async findBySlug(
    tenantId: string,
    slug: string,
    excludeCourseId?: Types.ObjectId,
  ): Promise<{ _id: Types.ObjectId } | null> {
    return this.courseModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        slug: slug.toLowerCase(),
        ...(excludeCourseId ? { _id: { $ne: excludeCourseId } } : {}),
      })
      .select('_id')
      .lean();
  }

  async findPublishedBySlug(
    tenantId: string,
    slug: string,
  ): Promise<Record<string, any> | null> {
    return this.courseModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        slug: slug.toLowerCase(),
        status: CoursePublishStatus.PUBLISHED,
        deleted_at: null,
      })
      .lean();
  }

  async findByIdInTenant(
    tenantId: string,
    courseId: string,
    includeDeleted = false,
  ): Promise<CourseDocument | null> {
    if (!Types.ObjectId.isValid(courseId)) return null;
    return this.courseModel.findOne({
      _id: new Types.ObjectId(courseId),
      tenant_id: new Types.ObjectId(tenantId),
      ...(includeDeleted ? {} : { deleted_at: null }),
    });
  }

  async findByIdLean(
    tenantId: string,
    courseId: string,
    includeDeleted = false,
  ): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(courseId)) return null;
    return this.courseModel
      .findOne({
        _id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
        ...(includeDeleted ? {} : { deleted_at: null }),
      })
      .lean();
  }

  async countByTenant(tenantId: string): Promise<number> {
    if (!Types.ObjectId.isValid(tenantId)) return 0;
    return this.courseModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      deleted_at: null,
    });
  }

  async createCourse(data: Record<string, any>): Promise<CourseDocument> {
    return this.courseModel.create(data);
  }

  async saveCourse(course: CourseDocument): Promise<CourseDocument> {
    return course.save();
  }

  async findManagedCourses(tenantId: string): Promise<Array<Record<string, any>>> {
    return this.courseModel
      .find({ tenant_id: new Types.ObjectId(tenantId), deleted_at: null })
      .sort({ updatedAt: -1 })
      .lean()
      .exec();
  }

  async findDeletedCourses(tenantId: string): Promise<Array<Record<string, any>>> {
    return this.courseModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        deleted_at: { $ne: null },
      })
      .sort({ deleted_at: -1 })
      .lean()
      .exec();
  }

  async softDeleteCourse(
    tenantId: string,
    courseId: string,
  ): Promise<CourseDocument | null> {
    if (!Types.ObjectId.isValid(courseId)) return null;
    return this.courseModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
        deleted_at: null,
      },
      {
        $set: {
          deleted_at: new Date(),
          status: CoursePublishStatus.ARCHIVED,
        },
      },
      { new: true },
    );
  }

  async restoreCourse(
    tenantId: string,
    courseId: string,
  ): Promise<CourseDocument | null> {
    if (!Types.ObjectId.isValid(courseId)) return null;
    return this.courseModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
        deleted_at: { $ne: null },
      },
      {
        $set: {
          deleted_at: null,
          status: CoursePublishStatus.DRAFT,
        },
      },
      { new: true },
    );
  }

  async hardDeleteCourse(
    tenantId: string,
    courseId: string,
  ): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(courseId)) return null;
    const tenantObjectId = new Types.ObjectId(tenantId);
    const courseObjectId = new Types.ObjectId(courseId);
    const deleted = await this.courseModel
      .findOneAndDelete({
        _id: courseObjectId,
        tenant_id: tenantObjectId,
      })
      .lean();
    if (!deleted) return null;

    await Promise.all([
      this.moduleModel.deleteMany({
        tenant_id: tenantObjectId,
        course_id: courseObjectId,
      }),
      this.lessonModel.deleteMany({
        tenant_id: tenantObjectId,
        course_id: courseObjectId,
      }),
    ]);

    return deleted;
  }

  async findPublicCatalog(
    tenantId: string,
    filters: CourseCatalogQuery,
  ): Promise<{ items: Array<Record<string, any>>; total: number }> {
    const query: Record<string, any> = {
      tenant_id: new Types.ObjectId(tenantId),
      status: CoursePublishStatus.PUBLISHED,
      deleted_at: null,
    };

    if (filters.category) query.category = filters.category;
    if (filters.accessType) query.access_type = filters.accessType;
    if (filters.search) {
      query.$or = [
        { title: { $regex: filters.search, $options: 'i' } },
        { description: { $regex: filters.search, $options: 'i' } },
        { tags: { $in: [new RegExp(filters.search, 'i')] } },
      ];
    }

    const [items, total] = await Promise.all([
      this.courseModel
        .find(query)
        .select(
          'slug title subtitle description category tags level language thumbnail_url access_type price currency currency_prices total_enrollments total_lessons createdAt',
        )
        .sort({ createdAt: -1 })
        .skip((filters.page - 1) * filters.limit)
        .limit(filters.limit)
        .lean()
        .exec(),
      this.courseModel.countDocuments(query),
    ]);

    return { items, total };
  }

  async incrementEnrollments(
    tenantId: string,
    courseId: string,
    delta = 1,
  ): Promise<void> {
    await this.courseModel.updateOne(
      {
        _id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
      },
      { $inc: { total_enrollments: delta } },
    );
  }

  async syncTotalLessons(
    tenantId: string,
    courseId: string,
  ): Promise<{ total: number; slug?: string }> {
    const tenantObjectId = new Types.ObjectId(tenantId);
    const courseObjectId = new Types.ObjectId(courseId);
    const total = await this.lessonModel.countDocuments({
      tenant_id: tenantObjectId,
      course_id: courseObjectId,
    });

    const updated = await this.courseModel
      .findOneAndUpdate(
        { _id: courseObjectId, tenant_id: tenantObjectId },
        { $set: { total_lessons: total } },
        { new: true },
      )
      .select('slug')
      .lean();

    return { total, slug: updated?.slug };
  }

  async countModulesByCourse(
    tenantId: string,
    courseId: string,
  ): Promise<number> {
    return this.moduleModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
    });
  }

  async findModulesByCourse(
    tenantId: string,
    courseId: string,
  ): Promise<Array<Record<string, any>>> {
    return this.moduleModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        course_id: new Types.ObjectId(courseId),
      })
      .sort({ sequence: 1 })
      .lean();
  }

  async findModuleById(
    tenantId: string,
    courseId: string,
    moduleId: string,
  ): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(moduleId)) return null;
    return this.moduleModel
      .findOne({
        _id: new Types.ObjectId(moduleId),
        course_id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
      })
      .lean();
  }

  async createModule(data: Record<string, any>): Promise<CourseModuleDocument> {
    return this.moduleModel.create(data);
  }

  async updateModule(
    tenantId: string,
    courseId: string,
    moduleId: string,
    input: Partial<CreateModuleInput>,
  ): Promise<CourseModuleDocument | null> {
    if (!Types.ObjectId.isValid(moduleId)) return null;
    return this.moduleModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(moduleId),
        course_id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
      },
      {
        $set: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.sequence !== undefined ? { sequence: input.sequence } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.dripDays !== undefined ? { drip_days: input.dripDays } : {}),
          ...(input.isFreePreview !== undefined
            ? { is_free_preview: input.isFreePreview }
            : {}),
        },
      },
      { new: true },
    );
  }

  async deleteModuleAndLessons(
    tenantId: string,
    courseId: string,
    moduleId: string,
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(moduleId)) return false;
    const tenantObjectId = new Types.ObjectId(tenantId);
    const deleted = await this.moduleModel.findOneAndDelete({
      _id: new Types.ObjectId(moduleId),
      course_id: new Types.ObjectId(courseId),
      tenant_id: tenantObjectId,
    });
    if (!deleted) return false;

    await this.lessonModel.deleteMany({
      tenant_id: tenantObjectId,
      course_id: new Types.ObjectId(courseId),
      module_id: deleted._id,
    });
    return true;
  }

  async findPublicLessonsByCourse(
    tenantId: string,
    courseId: string,
  ): Promise<Array<Record<string, any>>> {
    return this.lessonModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        course_id: new Types.ObjectId(courseId),
      })
      .select(
        'module_id title sequence type duration_seconds is_preview is_mandatory',
      )
      .sort({ sequence: 1 })
      .lean();
  }

  async findAllLessonsByCourse(
    tenantId: string,
    courseId: string,
  ): Promise<Array<Record<string, any>>> {
    return this.lessonModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        course_id: new Types.ObjectId(courseId),
      })
      .sort({ sequence: 1 })
      .lean();
  }

  async findLessonById(
    tenantId: string,
    courseId: string,
    lessonId: string,
  ): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(lessonId)) return null;
    return this.lessonModel
      .findOne({
        _id: new Types.ObjectId(lessonId),
        course_id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
      })
      .lean();
  }

  async countLessonsInModule(
    tenantId: string,
    courseId: string,
    moduleId: string,
  ): Promise<number> {
    return this.lessonModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      module_id: new Types.ObjectId(moduleId),
    });
  }

  async countCourseLessons(
    tenantId: string,
    courseId: string,
    mandatoryOnly = false,
  ): Promise<number> {
    return this.lessonModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      ...(mandatoryOnly ? { is_mandatory: true } : {}),
    });
  }

  async createLesson(data: {
    tenant_id: Types.ObjectId;
    course_id: Types.ObjectId;
    module_id: Types.ObjectId;
    title: string;
    sequence: number;
    type: LessonType;
    duration_seconds: number;
    is_preview: boolean;
    is_mandatory: boolean;
    content: LessonContent;
    resources: LessonResource[];
  }): Promise<LessonDocument> {
    return this.lessonModel.create(data);
  }

  async updateLesson(
    tenantId: string,
    courseId: string,
    lessonId: string,
    fields: Record<string, any>,
  ): Promise<LessonDocument | null> {
    if (!Types.ObjectId.isValid(lessonId)) return null;
    return this.lessonModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(lessonId),
        course_id: new Types.ObjectId(courseId),
        tenant_id: new Types.ObjectId(tenantId),
      },
      { $set: fields },
      { new: true },
    );
  }

  async deleteLesson(
    tenantId: string,
    courseId: string,
    lessonId: string,
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(lessonId)) return false;
    const deleted = await this.lessonModel.findOneAndDelete({
      _id: new Types.ObjectId(lessonId),
      course_id: new Types.ObjectId(courseId),
      tenant_id: new Types.ObjectId(tenantId),
    });
    return Boolean(deleted);
  }

  async reorderModules(
    tenantId: string,
    courseId: string,
    orderedIds: string[],
  ): Promise<void> {
    const validIds = orderedIds.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) return;

    await this.moduleModel.bulkWrite(
      validIds.map((id, index) => ({
        updateOne: {
          filter: {
            _id: new Types.ObjectId(id),
            course_id: new Types.ObjectId(courseId),
            tenant_id: new Types.ObjectId(tenantId),
          },
          update: { $set: { sequence: index } },
        },
      })),
    );
  }

  async reorderLessons(
    tenantId: string,
    courseId: string,
    moduleId: string,
    orderedIds: string[],
  ): Promise<void> {
    const validIds = orderedIds.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) return;

    await this.lessonModel.bulkWrite(
      validIds.map((id, index) => ({
        updateOne: {
          filter: {
            _id: new Types.ObjectId(id),
            course_id: new Types.ObjectId(courseId),
            module_id: new Types.ObjectId(moduleId),
            tenant_id: new Types.ObjectId(tenantId),
          },
          update: { $set: { sequence: index } },
        },
      })),
    );
  }

  async findLessonsReferencingVideo(
    tenantId: string,
    videoAssetId: string,
  ): Promise<Array<{ _id: Types.ObjectId; title: string; course_id: Types.ObjectId }>> {
    return this.lessonModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        $or: [
          { 'content.videoAssetId': videoAssetId },
          { 'content.blocks.videoAssetId': videoAssetId },
        ],
      })
      .select('_id title course_id')
      .lean()
      .exec();
  }
}
