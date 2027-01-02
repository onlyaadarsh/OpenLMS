import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { VideoProcessingStatus } from '@openlms/types';
import { VideoAsset, VideoAssetDocument } from '../schema/video-asset.schema';

@Injectable()
export class VideoRepository {
  constructor(
    @InjectModel(VideoAsset.name)
    private readonly videoModel: Model<VideoAssetDocument>,
  ) {}

  async create(data: Partial<VideoAsset> & { _id?: Types.ObjectId }): Promise<VideoAssetDocument> {
    return this.videoModel.create(data);
  }

  async findById(tenantId: string, videoId: string): Promise<VideoAssetDocument | null> {
    if (!Types.ObjectId.isValid(videoId)) return null;
    return this.videoModel.findOne({
      _id: new Types.ObjectId(videoId),
      tenant_id: new Types.ObjectId(tenantId),
      status: { $ne: VideoProcessingStatus.DELETED },
    });
  }

  async findByIdLean(
    tenantId: string,
    videoId: string,
  ): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(videoId)) return null;
    return this.videoModel
      .findOne({
        _id: new Types.ObjectId(videoId),
        tenant_id: new Types.ObjectId(tenantId),
        status: { $ne: VideoProcessingStatus.DELETED },
      })
      .lean()
      .exec();
  }

  async findManyByIdsLean(
    tenantId: string,
    videoIds: string[],
  ): Promise<Array<Record<string, any>>> {
    const validIds = videoIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) return [];
    return this.videoModel
      .find({
        _id: { $in: validIds },
        tenant_id: new Types.ObjectId(tenantId),
        status: { $ne: VideoProcessingStatus.DELETED },
      })
      .lean()
      .exec();
  }

  async countByTenant(tenantId: string): Promise<number> {
    if (!Types.ObjectId.isValid(tenantId)) return 0;
    return this.videoModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      status: { $ne: VideoProcessingStatus.DELETED },
    });
  }

  /**
   * Sums `source_size_bytes` for all non-deleted videos belonging to a tenant.
   * Note: `aggregate()` bypasses `tenantScopePlugin`, so `tenant_id` is matched explicitly.
   */
  async sumStorageBytesByTenant(
    tenantId: string,
    excludeVideoId?: string,
  ): Promise<number> {
    if (!Types.ObjectId.isValid(tenantId)) return 0;
    const match: Record<string, any> = {
      tenant_id: new Types.ObjectId(tenantId),
      status: { $ne: VideoProcessingStatus.DELETED },
    };
    if (excludeVideoId && Types.ObjectId.isValid(excludeVideoId)) {
      match._id = { $ne: new Types.ObjectId(excludeVideoId) };
    }
    const rows = await this.videoModel.aggregate<{ totalBytes: number }>([
      { $match: match },
      {
        $group: {
          _id: null,
          totalBytes: { $sum: { $ifNull: ['$source_size_bytes', 0] } },
        },
      },
    ]);
    return Math.max(0, Number(rows?.[0]?.totalBytes || 0));
  }

  async listByTenant(
    tenantId: string,
    filters: { status?: string; search?: string; limit?: number } = {},
  ): Promise<Array<Record<string, any>>> {
    const query: Record<string, any> = {
      tenant_id: new Types.ObjectId(tenantId),
      status: { $ne: VideoProcessingStatus.DELETED },
    };
    if (filters.status && filters.status !== 'all') {
      query.status = filters.status;
    }
    if (filters.search) {
      const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { original_file_name: { $regex: escaped, $options: 'i' } },
      ];
    }
    return this.videoModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(Math.min(100, Math.max(1, filters.limit ?? 50)))
      .lean()
      .exec();
  }

  async updateById(
    tenantId: string,
    videoId: string,
    fields: Record<string, any>,
  ): Promise<VideoAssetDocument | null> {
    if (!Types.ObjectId.isValid(videoId)) return null;
    return this.videoModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(videoId),
        tenant_id: new Types.ObjectId(tenantId),
      },
      { $set: fields },
      { new: true },
    );
  }

  async findStalePendingUploads(
    olderThan: Date,
  ): Promise<Array<VideoAssetDocument>> {
    return this.videoModel
      .find({
        status: VideoProcessingStatus.PENDING_UPLOAD,
        updatedAt: { $lt: olderThan },
      })
      .limit(100)
      .exec();
  }

  async deleteById(tenantId: string, videoId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(videoId)) return false;
    const deleted = await this.videoModel.findOneAndDelete({
      _id: new Types.ObjectId(videoId),
      tenant_id: new Types.ObjectId(tenantId),
    });
    return Boolean(deleted);
  }
}
