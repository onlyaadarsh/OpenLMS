import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from 'src/modules/ai/ai.module';
import { TenantModule } from 'src/modules/tenant/tenant.module';
import { CourseController } from './controller/course.controller';
import { CourseRepository } from './repository/course.repository';
import { Course, CourseSchema } from './schema/course.schema';
import { Lesson, LessonSchema } from './schema/lesson.schema';
import {
  CourseModuleRecord,
  CourseModuleSchema,
} from './schema/module.schema';
import { CourseService } from './service/course.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: CourseModuleRecord.name, schema: CourseModuleSchema },
      { name: Lesson.name, schema: LessonSchema },
    ]),
    forwardRef(() => AiModule),
    forwardRef(() => TenantModule),
  ],
  controllers: [CourseController],
  providers: [CourseRepository, CourseService],
  exports: [CourseRepository, CourseService],
})
export class CourseModule {}
