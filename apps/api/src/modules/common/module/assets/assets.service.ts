import { Model } from 'mongoose';
import { createAssetDto } from './assets.dto';
import { Asset, AssetDocument } from './asset.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';

@Injectable()
export class AssetsService {
  constructor(
    @InjectModel(Asset.name) private readonly assetModel: Model<AssetDocument>,
  ) {}

  async createAssetsRecord(createAssetDto: createAssetDto) {
    const createdAsset = new this.assetModel(createAssetDto);
    return createdAsset.save();
  }
  async getAssetById(id: string, userId: string) {
    return this.assetModel.findOne({ _id: id, userId }).exec();
  }

  async deleteAssetById(id: string, userId: string) {
    return this.assetModel.findOneAndDelete({ _id: id, userId }).exec();
  }
}
