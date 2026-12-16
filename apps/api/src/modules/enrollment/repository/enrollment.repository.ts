import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CoursePublishStatus,
  EnrollmentStatus,
  LessonProgressStatus,
} from '@openlms/types';
import { Enrollment, EnrollmentDocument } from '../schemas/enrollment.schema';
import {
  LessonProgress,
  LessonProgressDocument,
} from '../schemas/lesson-progress.schema';

@Injectable()
export class EnrollmentRepository {
  constructor(
    @InjectModel(Enrollment.name)
    private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(LessonProgress.name)
    private readonly progressModel: Model<LessonProgressDocument>,
  ) {}

  async findEnrollment(
    tenantId: string,
    courseId: string,
    userId: string,
  ): Promise<EnrollmentDocument | null> {
    if (!Types.ObjectId.isValid(courseId) || !Types.ObjectId.isValid(userId)) {
      return null;
    }
    return this.enrollmentModel.findOne({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      user_id: new Types.ObjectId(userId),
    });
  }

  async findActiveEnrollment(
    tenantId: string,
    courseId: string,
    userId: string,
  ): Promise<EnrollmentDocument | null> {
    if (!Types.ObjectId.isValid(courseId) || !Types.ObjectId.isValid(userId)) {
      return null;
    }
    return this.enrollmentModel.findOne({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      user_id: new Types.ObjectId(userId),
      status: { $in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
    });
  }

  async findEnrollmentLean(
    tenantId: string,
    courseId: string,
    userId: string,
  ): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(courseId) || !Types.ObjectId.isValid(userId)) {
      return null;
    }
    return this.enrollmentModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        course_id: new Types.ObjectId(courseId),
        user_id: new Types.ObjectId(userId),
      })
      .lean();
  }

  async createEnrollment(data: {
    tenant_id: Types.ObjectId;
    course_id: Types.ObjectId;
    user_id: Types.ObjectId;
    status: EnrollmentStatus;
    order_id?: Types.ObjectId;
    enrolled_at: Date;
  }): Promise<EnrollmentDocument> {
    return this.enrollmentModel.create(data);
  }

  async saveEnrollment(
    enrollment: EnrollmentDocument,
  ): Promise<EnrollmentDocument> {
    return enrollment.save();
  }

  async findUserEnrollmentsWithCourse(
    tenantId: string,
    userId: string,
  ): Promise<Array<Record<string, any>>> {
    if (!Types.ObjectId.isValid(tenantId) || !Types.ObjectId.isValid(userId)) {
      return [];
    }
    const tenantObjId = new Types.ObjectId(tenantId);
    const userObjId = new Types.ObjectId(userId);

    return this.enrollmentModel
      .aggregate([
        {
          $match: {
            tenant_id: tenantObjId,
            user_id: userObjId,
            status: { $in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
          },
        },
        {
          $lookup: {
            from: 'courses',
            let: { courseId: '$course_id' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ['$_id', '$$courseId'] },
                      { $eq: ['$tenant_id', tenantObjId] },
                    ],
                  },
                },
              },
              {
                $project: {
                  slug: 1,
                  title: 1,
                  subtitle: 1,
                  thumbnail_url: 1,
                  category: 1,
                  total_lessons: 1,
                  access_type: 1,
                  status: 1,
                },
              },
            ],
            as: 'course_id',
          },
        },
        { $unwind: '$course_id' },
        {
          $match: {
            $or: [
              { 'course_id.status': CoursePublishStatus.PUBLISHED },
              { status: EnrollmentStatus.COMPLETED },
              { progress_percent: { $gte: 100 } },
            ],
          },
        },
        { $sort: { updatedAt: -1 } },
      ])
      .exec();
  }

  async touchLastAccessed(enrollmentId: Types.ObjectId): Promise<void> {
    await this.enrollmentModel.updateOne(
      { _id: enrollmentId },
      { $set: { last_accessed_at: new Date() } },
    );
  }

  async findProgressByEnrollment(
    tenantId: string,
    enrollmentId: Types.ObjectId,
  ): Promise<Array<Record<string, any>>> {
    return this.progressModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        enrollment_id: enrollmentId,
      })
      .lean()
      .exec();
  }

  async upsertLessonProgress(params: {
    tenantId: string;
    enrollmentId: Types.ObjectId;
    userId: string;
    courseId: string;
    lessonId: string;
    status: LessonProgressStatus;
    watchPositionSeconds?: number;
    quizScore?: number;
    assignmentSubmissionUrl?: string;
    codeSubmission?: string;
    codeLanguage?: string;
    passedTestCount?: number;
    totalTestCount?: number;
  }): Promise<LessonProgressDocument> {
    const tenantObjectId = new Types.ObjectId(params.tenantId);
    const isCompleted = params.status === LessonProgressStatus.COMPLETED;

    return this.progressModel.findOneAndUpdate(
      {
        tenant_id: tenantObjectId,
        enrollment_id: params.enrollmentId,
        lesson_id: new Types.ObjectId(params.lessonId),
      },
      {
        $set: {
          tenant_id: tenantObjectId,
          enrollment_id: params.enrollmentId,
          user_id: new Types.ObjectId(params.userId),
          course_id: new Types.ObjectId(params.courseId),
          lesson_id: new Types.ObjectId(params.lessonId),
          status: params.status,
          ...(params.watchPositionSeconds !== undefined
            ? { watch_position_seconds: params.watchPositionSeconds }
            : {}),
          ...(params.quizScore !== undefined
            ? { quiz_score: params.quizScore }
            : {}),
          ...(params.assignmentSubmissionUrl !== undefined
            ? { assignment_submission_url: params.assignmentSubmissionUrl }
            : {}),
          ...(params.codeSubmission !== undefined
            ? { code_submission: params.codeSubmission }
            : {}),
          ...(params.codeLanguage !== undefined
            ? { code_language: params.codeLanguage }
            : {}),
          ...(params.passedTestCount !== undefined
            ? { passed_test_count: params.passedTestCount }
            : {}),
          ...(params.totalTestCount !== undefined
            ? { total_test_count: params.totalTestCount }
            : {}),
          ...(isCompleted ? { completed_at: new Date() } : {}),
        },
      },
      { upsert: true, new: true },
    );
  }

  async countCompletedLessons(
    tenantId: string,
    enrollmentId: Types.ObjectId,
  ): Promise<number> {
    return this.progressModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      enrollment_id: enrollmentId,
      status: LessonProgressStatus.COMPLETED,
    });
  }
}
