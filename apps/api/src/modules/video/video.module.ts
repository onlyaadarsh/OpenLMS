import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CacheModule } from 'src/modules/cache/cache.module';
import { CourseModule } from 'src/modules/course/course.module';
import { EnrollmentModule } from 'src/modules/enrollment/enrollment.module';
import { StorageModule } from 'src/modules/storage/storage.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { VideoController } from './controller/video.controller';
import { VideoRepository } from './repository/video.repository';
import { VideoAsset, VideoAssetSchema } from './schema/video-asset.schema';
import { HlsDeliveryService } from './service/hls-delivery.service';
import { VideoQueueService } from './service/video-queue.service';
import { VideoService } from './service/video.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: VideoAsset.name, schema: VideoAssetSchema },
    ]),
    StorageModule,
    CacheModule,
    TenantModule,
    forwardRef(() => CourseModule),
    forwardRef(() => EnrollmentModule),
  ],
  controllers: [VideoController],
  providers: [
    VideoRepository,
    VideoQueueService,
    HlsDeliveryService,
    VideoService,
  ],
  exports: [VideoRepository, HlsDeliveryService, VideoService],
})
export class VideoModule {}
