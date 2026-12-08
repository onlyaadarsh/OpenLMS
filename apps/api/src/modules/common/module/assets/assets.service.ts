import { Injectable } from '@nestjs/common';
import { createAssetDto } from './assets.dto';
import { AssetsRepository } from './assets.repository';

@Injectable()
export class AssetsService {
  constructor(private readonly assetsRepository: AssetsRepository) {}

  async createAssetsRecord(dto: createAssetDto) {
    return this.assetsRepository.createAsset(dto);
  }

  async getAssetById(id: string, userId: string) {
    return this.assetsRepository.findByIdAndUser(id, userId);
  }

  async deleteAssetById(id: string, userId: string) {
    return this.assetsRepository.deleteByIdAndUser(id, userId);
  }
}
