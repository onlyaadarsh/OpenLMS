import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CertificateModule } from 'src/modules/certificate/certificate.module';
import { CourseModule } from 'src/modules/course/course.module';
import { IntegrationModule } from 'src/modules/integration/integration.module';
import { StorageModule } from 'src/modules/storage/storage.module';
import { VideoModule } from 'src/modules/video/video.module';
import { EnrollmentController } from './enrollment.controller';
import { EnrollmentService } from './enrollment.service';
import { EnrollmentRepository } from './repository/enrollment.repository';
import { Enrollment, EnrollmentSchema } from './schemas/enrollment.schema';
import {
  LessonProgress,
  LessonProgressSchema,
} from './schemas/lesson-progress.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: LessonProgress.name, schema: LessonProgressSchema },
    ]),
    forwardRef(() => CourseModule),
    StorageModule,
    forwardRef(() => CertificateModule),
    forwardRef(() => IntegrationModule),
    forwardRef(() => VideoModule),
  ],
  controllers: [EnrollmentController],
  providers: [EnrollmentRepository, EnrollmentService],
  exports: [EnrollmentRepository, EnrollmentService],
})
export class EnrollmentModule {}
