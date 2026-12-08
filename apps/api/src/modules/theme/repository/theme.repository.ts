import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ThemeStatus } from '@openlms/types';
import {
  ThemeConfigDocument,
  ThemeConfigRecord,
} from '../schemas/theme-config.schema';

@Injectable()
export class ThemeRepository {
  constructor(
    @InjectModel(ThemeConfigRecord.name)
    private readonly themeModel: Model<ThemeConfigDocument>,
  ) {}

  async findPublishedDoc(
    tenantId: string,
  ): Promise<ThemeConfigDocument | null> {
    return this.themeModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        status: ThemeStatus.PUBLISHED,
      })
      .sort({ version: -1 })
      .setOptions({ bypassTenantCheck: true });
  }

  async findPublishedLean(
    tenantId: string,
  ): Promise<Record<string, any> | null> {
    return this.themeModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        status: ThemeStatus.PUBLISHED,
      })
      .sort({ version: -1 })
      .setOptions({ bypassTenantCheck: true })
      .lean();
  }

  async findDraftDoc(tenantId: string): Promise<ThemeConfigDocument | null> {
    return this.themeModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        status: ThemeStatus.DRAFT,
      })
      .sort({ version: -1 });
  }

  async findDraftLean(tenantId: string): Promise<Record<string, any> | null> {
    return this.themeModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        status: ThemeStatus.DRAFT,
      })
      .sort({ version: -1 })
      .lean();
  }

  async findLatestVersionNumber(tenantId: string): Promise<number> {
    const latest = await this.themeModel
      .findOne({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ version: -1 })
      .select('version')
      .lean();
    return latest?.version ?? 0;
  }

  async findByVersionLean(
    tenantId: string,
    version: number,
  ): Promise<Record<string, any> | null> {
    return this.themeModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        version,
      })
      .lean();
  }

  async createTheme(data: Record<string, any>): Promise<ThemeConfigDocument> {
    return this.themeModel.create(data);
  }

  async saveTheme(doc: ThemeConfigDocument): Promise<ThemeConfigDocument> {
    return doc.save();
  }

  async archivePublishedThemes(tenantId: string): Promise<void> {
    await this.themeModel.updateMany(
      {
        tenant_id: new Types.ObjectId(tenantId),
        status: ThemeStatus.PUBLISHED,
      },
      { $set: { status: ThemeStatus.ARCHIVED } },
    );
  }

  async listHistory(tenantId: string): Promise<Array<Record<string, any>>> {
    return this.themeModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .select('version status presetId publishedAt updatedAt branding.brandName')
      .sort({ version: -1 })
      .limit(20)
      .lean()
      .exec();
  }
}
