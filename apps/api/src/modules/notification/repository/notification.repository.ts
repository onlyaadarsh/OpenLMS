import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { EmailLog, EmailLogDocument } from '../schemas/email-log.schema';

@Injectable()
export class NotificationRepository {
  constructor(
    @InjectModel(EmailLog.name)
    private readonly emailLogModel: Model<EmailLogDocument>,
  ) {}

  async createLog(data: Partial<EmailLog>): Promise<EmailLogDocument> {
    const doc = new this.emailLogModel(data);
    return doc.save();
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
