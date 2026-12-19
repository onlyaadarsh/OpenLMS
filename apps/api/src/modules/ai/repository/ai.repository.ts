import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AiConfig, AiConfigDocument } from '../schemas/ai-config.schema';
import { AiUsageLog, AiUsageLogDocument } from '../schemas/ai-usage-log.schema';
import {
  KnowledgeChunk,
  KnowledgeChunkDocument,
} from '../schemas/knowledge-chunk.schema';

@Injectable()
export class AiRepository {
  constructor(
    @InjectModel(AiConfig.name)
    private readonly configModel: Model<AiConfigDocument>,
    @InjectModel(AiUsageLog.name)
    private readonly usageModel: Model<AiUsageLogDocument>,
    @InjectModel(KnowledgeChunk.name)
    private readonly chunkModel: Model<KnowledgeChunkDocument>,
  ) {}

  async findConfigByTenant(tenantId: string) {
    return this.configModel
      .findOne({ tenant_id: new Types.ObjectId(tenantId) })
      .lean();
  }

  async upsertConfig(tenantId: string, update: Partial<AiConfig>) {
    return this.configModel
      .findOneAndUpdate(
        { tenant_id: new Types.ObjectId(tenantId) },
        {
          $set: {
            ...update,
            tenant_id: new Types.ObjectId(tenantId),
          },
        },
        { new: true, upsert: true },
      )
      .lean();
  }

  async createUsageLog(data: Partial<AiUsageLog>): Promise<AiUsageLogDocument> {
    const doc = new this.usageModel(data);
    return doc.save();
  }

  async sumMonthlyTokensByTenant(
    tenantId: string,
    sinceDate: Date,
  ): Promise<number> {
    const rows = await this.usageModel.aggregate([
      {
        $match: {
          tenant_id: new Types.ObjectId(tenantId),
          status: 'success',
          createdAt: { $gte: sinceDate },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: '$total_tokens' },
        },
      },
    ]);
    return Number(rows?.[0]?.total || 0);
  }

  async listRecentUsageLogs(tenantId: string, limit = 25) {
    return this.usageModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async listUsageLogsPaginated(
    tenantId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const limit = Math.min(
      50,
      Math.max(1, Math.floor(Number(params.limit) || 10)),
    );
    const skip = (page - 1) * limit;
    const filter = { tenant_id: new Types.ObjectId(tenantId) };

    const [items, total] = await Promise.all([
      this.usageModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.usageModel.countDocuments(filter),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async replaceSourceChunks(
    tenantId: string,
    courseId: string,
    lessonId: string,
    chunks: Array<Partial<KnowledgeChunk>>,
  ) {
    const filter = {
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      lesson_id: new Types.ObjectId(lessonId),
    };
    await this.chunkModel.deleteMany(filter);
    if (chunks.length === 0) return [];
    return this.chunkModel.insertMany(chunks);
  }

  async deleteChunksByLesson(
    tenantId: string,
    courseId: string,
    lessonId: string,
  ): Promise<number> {
    const result = await this.chunkModel.deleteMany({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
      lesson_id: new Types.ObjectId(lessonId),
    });
    return result.deletedCount ?? 0;
  }

  async countChunksByCourse(tenantId: string, courseId: string): Promise<number> {
    if (!Types.ObjectId.isValid(courseId)) return 0;
    return this.chunkModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      course_id: new Types.ObjectId(courseId),
    });
  }

  async findChunksByEnrolledCourses(
    tenantId: string,
    allowedCourseIds: string[],
    limit = 400,
  ) {
    const validIds = allowedCourseIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    if (validIds.length === 0) return [];

    return this.chunkModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        course_id: { $in: validIds },
      })
      .limit(limit)
      .lean();
  }
}
