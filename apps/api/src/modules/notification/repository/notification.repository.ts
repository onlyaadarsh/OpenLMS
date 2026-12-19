import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EmailLog, EmailLogDocument } from '../schemas/email-log.schema';
import {
  TenantEmailConfig,
  TenantEmailConfigDocument,
} from '../schemas/tenant-email-config.schema';

@Injectable()
export class NotificationRepository {
  constructor(
    @InjectModel(EmailLog.name)
    private readonly emailLogModel: Model<EmailLogDocument>,
    @Optional()
    @InjectModel(TenantEmailConfig.name)
    private readonly emailConfigModel?: Model<TenantEmailConfigDocument>,
  ) {}

  async createLog(data: Partial<EmailLog>): Promise<EmailLogDocument> {
    const doc = new this.emailLogModel(data);
    return doc.save();
  }

  async findSmtpConfigByTenant(
    tenantId: string,
  ): Promise<Record<string, any> | null> {
    if (!this.emailConfigModel || !Types.ObjectId.isValid(tenantId)) {
      return null;
    }
    return this.emailConfigModel
      .findOne({ tenant_id: new Types.ObjectId(tenantId) })
      .lean();
  }

  async upsertSmtpConfig(
    tenantId: string,
    data: Partial<TenantEmailConfig>,
  ): Promise<Record<string, any>> {
    if (!this.emailConfigModel) {
      throw new Error('TenantEmailConfig model is not registered');
    }
    return this.emailConfigModel
      .findOneAndUpdate(
        { tenant_id: new Types.ObjectId(tenantId) },
        {
          $set: {
            ...data,
            tenant_id: new Types.ObjectId(tenantId),
          },
        },
        { upsert: true, new: true },
      )
      .lean();
  }

  async updateSmtpVerification(
    tenantId: string,
    status: 'verified' | 'failed',
    errorMessage?: string,
  ): Promise<void> {
    if (!this.emailConfigModel || !Types.ObjectId.isValid(tenantId)) {
      return;
    }
    await this.emailConfigModel.updateOne(
      { tenant_id: new Types.ObjectId(tenantId) },
      {
        $set: {
          last_verified_at: new Date(),
          last_test_status: status,
          last_test_error: errorMessage || undefined,
        },
      },
    );
  }

  async deleteSmtpConfig(tenantId: string): Promise<void> {
    if (!this.emailConfigModel || !Types.ObjectId.isValid(tenantId)) {
      return;
    }
    await this.emailConfigModel.deleteOne({
      tenant_id: new Types.ObjectId(tenantId),
    });
  }

  async listLogsByTenant(
    tenantId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const limit = Math.min(50, Math.max(1, Math.floor(Number(params.limit) || 10)));
    const skip = (page - 1) * limit;
    const filter = { tenant_id: new Types.ObjectId(tenantId) };

    const [items, total] = await Promise.all([
      this.emailLogModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-preview_html')
        .lean(),
      this.emailLogModel.countDocuments(filter),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }
}
