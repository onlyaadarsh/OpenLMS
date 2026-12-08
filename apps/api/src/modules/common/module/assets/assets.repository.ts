import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Asset, AssetDocument } from './asset.schema';
import { createAssetDto } from './assets.dto';

@Injectable()
export class AssetsRepository {
  constructor(
    @InjectModel(Asset.name)
    private readonly assetModel: Model<AssetDocument>,
  ) {}

  async createAsset(dto: createAssetDto): Promise<AssetDocument> {
    return this.assetModel.create(dto);
  }

  async findByIdAndUser(
    id: string,
    userId: string,
  ): Promise<AssetDocument | null> {
    return this.assetModel.findOne({ _id: id, userId }).exec();
  }

  async deleteByIdAndUser(
    id: string,
    userId: string,
  ): Promise<AssetDocument | null> {
    return this.assetModel.findOneAndDelete({ _id: id, userId }).exec();
  }
}
