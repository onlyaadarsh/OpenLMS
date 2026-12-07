import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Creator } from './schemas/creator.schema';

@Injectable()
export class CreatorService {
  constructor(
    @InjectModel(Creator.name) private creatorModel: Model<Creator>,
  ) {}

  async createCreator(user_id: string, payload: Partial<Creator>) {
    const existing = await this.creatorModel.findOne({ user_id });
    if (existing) return existing;

    const creator = new this.creatorModel({
      user_id: new Types.ObjectId(user_id),
      ...payload,
    });

    return creator.save();
  }

  async getCreatorByUser(user_id: string) {
    const creator = await this.creatorModel.findOne({ user_id }).exec();
    if (!creator) throw new NotFoundException('Creator profile not found');
    return creator;
  }

  async updateCreator(user_id: string, updateData: Partial<Creator>) {
    return this.creatorModel.findOneAndUpdate(
      { user_id },
      { $set: updateData },
      { new: true },
    );
  }

  async getCreatorDashboardData(user_id: string) {
    const creator = await this.getCreatorByUser(user_id);
    // Later, populate this with creator's courses, stats, etc.
    return creator;
  }
}
