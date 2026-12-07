import { Module } from '@nestjs/common';
import { AssetsService } from './assets.service';
import { MongooseModule } from '@nestjs/mongoose';
import { Asset, AssetSchema } from './asset.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Asset.name, schema: AssetSchema }]),
  ],
  providers: [AssetsService],
  exports: [AssetsService],
})
export class AssetsModule {}
