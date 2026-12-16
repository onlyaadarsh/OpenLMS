import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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
  ) {}

  async findBySlugLean(slug: string): Promise<Record<string, any> | null> {
    return this.tenantModel.findOne({ slug: slug.toLowerCase() }).lean();
  }

  async findByIdDoc(tenantId: string): Promise<TenantDocument | null> {
    if (!Types.ObjectId.isValid(tenantId)) return null;
    return this.tenantModel.findById(tenantId);
  }

  async findByIdLean(tenantId: string): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(tenantId)) return null;
    return this.tenantModel.findById(tenantId).lean();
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
