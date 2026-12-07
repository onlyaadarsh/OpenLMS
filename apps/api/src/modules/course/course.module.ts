import { Logger, Module } from '@nestjs/common';
import { CourseService } from './service/course.service';
import { CourseController } from './controller/course.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from './schema/course.schema';
import {
  GCPStorageService,
  LocalStorageService,
  S3StorageService,
} from '../common/service/Storage/Storage.service';
import { StorageAdapter } from '../common/service/Storage/interface/StorageAdapter';
import { ConfigService } from '@nestjs/config';
import { UserModule } from '../user/user.module';
import { Video, VideoModel } from './schema/video.schema';
import { AssetsService } from '../common/module/assets/assets.service';
import { AssetsModule } from '../common/module/assets/assets.module';
// import { Chapter, ChapterSchema } from './schema/chapter.schema';
// import { Assignment, AssignmentSchema } from './schema/assignment.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Course.name, schema: CourseSchema }]),
    MongooseModule.forFeature([{ name: Video.name, schema: VideoModel }]),
    UserModule,
    AssetsModule,
  ],
  controllers: [CourseController],
  providers: [
    CourseService,
    Logger,
    {
      provide: StorageAdapter,
      useFactory: (configService: ConfigService) => {
        const storageProvider = configService.get<string>('STORAGE_PROVIDER');
        if (storageProvider === 's3') {
          return new S3StorageService(configService);
        } else if (storageProvider === 'gcp') {
          return new GCPStorageService();
        } else {
          return new LocalStorageService(configService);
        }
      },
      inject: [ConfigService],
    },
  ],
})
export class CourseModule {}
