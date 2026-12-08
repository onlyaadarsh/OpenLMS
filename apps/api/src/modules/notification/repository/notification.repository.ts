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

  async listLogsByTenant(tenantId: string, limit = 30) {
    return this.emailLogModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('-preview_html')
      .lean();
  }
}
