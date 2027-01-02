import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { TenantStatus, VideoProcessingStatus } from '@openlms/types';
import { Course, CourseDocument } from '../../course/schema/course.schema';
import {
  VideoAsset,
  VideoAssetDocument,
} from '../../video/schema/video-asset.schema';
import { Tenant, TenantDocument } from '../schemas/tenant.schema';
import {
  TenantDomain,
  TenantDomainDocument,
} from '../schemas/tenant-domain.schema';

@Injectable()
export class TenantRepository {
  constructor(
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<TenantDocument>,
    @InjectModel(TenantDomain.name)
    private readonly domainModel: Model<TenantDomainDocument>,
    @Optional()
    @InjectModel(Course.name)
    private readonly courseModel?: Model<CourseDocument>,
    @Optional()
    @InjectModel(VideoAsset.name)
    private readonly videoModel?: Model<VideoAssetDocument>,
  ) {}

  async countCoursesByTenant(tenantId: string): Promise<number> {
    if (!this.courseModel || !Types.ObjectId.isValid(tenantId)) return 0;
    return this.courseModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      deleted_at: null,
    });
  }

  async countVideosByTenant(tenantId: string): Promise<number> {
    if (!this.videoModel || !Types.ObjectId.isValid(tenantId)) return 0;
    return this.videoModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      status: { $ne: VideoProcessingStatus.DELETED },
    });
  }

  /**
   * Sums `source_size_bytes` for all non-deleted videos belonging to a tenant.
   * Note: `aggregate()` bypasses `tenantScopePlugin`, so `tenant_id` is matched explicitly.
   */
  async sumVideoStorageBytesByTenant(tenantId: string): Promise<number> {
    if (!this.videoModel || !Types.ObjectId.isValid(tenantId)) return 0;
    const rows = await this.videoModel.aggregate<{ totalBytes: number }>([
      {
        $match: {
          tenant_id: new Types.ObjectId(tenantId),
          status: { $ne: VideoProcessingStatus.DELETED },
        },
      },
      {
        $group: {
          _id: null,
          totalBytes: { $sum: { $ifNull: ['$source_size_bytes', 0] } },
        },
      },
    ]);
    return Math.max(0, Number(rows?.[0]?.totalBytes || 0));
  }

  async findBySlugLean(slug: string): Promise<Record<string, any> | null> {
    return this.tenantModel.findOne({ slug: slug.toLowerCase() }).lean();
  }

  async countTenantsByOwner(ownerUserId: string): Promise<number> {
    if (!Types.ObjectId.isValid(ownerUserId)) return 0;
    return this.tenantModel.countDocuments({
      owner_user_id: new Types.ObjectId(ownerUserId),
      status: { $ne: TenantStatus.SUSPENDED },
    });
  }

  async findByOwnerLean(
    ownerUserId: string,
  ): Promise<Array<Record<string, any>>> {
    if (!Types.ObjectId.isValid(ownerUserId)) return [];
    return this.tenantModel
      .find({
        owner_user_id: new Types.ObjectId(ownerUserId),
        status: { $ne: TenantStatus.SUSPENDED },
      })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  async findByOwnerAllLean(
    ownerUserId: string,
  ): Promise<Array<Record<string, any>>> {
    if (!Types.ObjectId.isValid(ownerUserId)) return [];
    return this.tenantModel
      .find({
        owner_user_id: new Types.ObjectId(ownerUserId),
      })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
  }

  async findByIdDoc(tenantId: string): Promise<TenantDocument | null> {
    if (!Types.ObjectId.isValid(tenantId)) return null;
    return this.tenantModel.findById(tenantId);
  }

  async findByIdLean(tenantId: string): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(tenantId)) return null;
    return this.tenantModel.findById(tenantId).lean();
  }

  async findManyByIdsLean(
    tenantIds: string[],
  ): Promise<Array<Record<string, any>>> {
    const validIds = tenantIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) return [];
    return this.tenantModel.find({ _id: { $in: validIds } }).lean();
  }

  async findDomainsByTenantsLean(
    tenantIds: string[],
  ): Promise<Array<Record<string, any>>> {
    const validIds = tenantIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (validIds.length === 0) return [];
    return this.domainModel.find({ tenant_id: { $in: validIds } }).lean();
  }

  async createTenant(data: Record<string, any>): Promise<TenantDocument> {
    return this.tenantModel.create(data);
  }

  async saveTenant(doc: TenantDocument): Promise<TenantDocument> {
    return doc.save();
  }

  async findDomainByHostLean(host: string): Promise<Record<string, any> | null> {
    return this.domainModel.findOne({ host: host.toLowerCase() }).lean();
  }

  async findDomainsByTenantLean(
    tenantId: string,
  ): Promise<Array<Record<string, any>>> {
    return this.domainModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .lean();
  }

  async findDomainByIdAndTenant(
    tenantId: string,
    domainId: string,
  ): Promise<TenantDomainDocument | null> {
    if (!Types.ObjectId.isValid(domainId)) return null;
    return this.domainModel.findOne({
      _id: new Types.ObjectId(domainId),
      tenant_id: new Types.ObjectId(tenantId),
    });
  }

  async createDomain(data: Record<string, any>): Promise<TenantDomainDocument> {
    return this.domainModel.create(data);
  }

  async saveDomain(doc: TenantDomainDocument): Promise<TenantDomainDocument> {
    return doc.save();
  }

  async updateSubdomainHost(domainId: string, host: string) {
    if (!Types.ObjectId.isValid(domainId)) return null;
    return this.domainModel.findByIdAndUpdate(
      domainId,
      { $set: { host: host.toLowerCase() } },
      { new: true },
    );
  }

  async clearPrimaryFlags(tenantId: string) {
    return this.domainModel.updateMany(
      { tenant_id: new Types.ObjectId(tenantId) },
      { $set: { is_primary: false } },
    );
  }

  async deleteDomainInTenant(tenantId: string, domainId: string) {
    if (!Types.ObjectId.isValid(domainId)) return null;
    return this.domainModel.findOneAndDelete({
      _id: new Types.ObjectId(domainId),
      tenant_id: new Types.ObjectId(tenantId),
    });
  }
}
