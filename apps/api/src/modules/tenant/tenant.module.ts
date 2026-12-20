import {
  forwardRef,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../course/schema/course.schema';
import { MembershipModule } from '../membership/membership.module';
import { ThemeModule } from '../theme/theme.module';
import { UserModule } from '../user/user.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { NotificationModule } from '../notification/notification.module';
import {
  MonthlyStudentActivity,
  MonthlyStudentActivitySchema,
} from './schemas/monthly-student-activity.schema';
import {
  MonthlyStudentUsage,
  MonthlyStudentUsageSchema,
} from './schemas/monthly-student-usage.schema';
import {
  VideoAsset,
  VideoAssetSchema,
} from '../video/schema/video-asset.schema';
import { CloudflareDomainsService } from './cloudflare-domains.service';
import { TenantRepository } from './repository/tenant.repository';
import {
  TenantDomain,
  TenantDomainSchema,
} from './schemas/tenant-domain.schema';
import { Tenant, TenantSchema } from './schemas/tenant.schema';
import { TenantResolutionMiddleware } from './tenant-resolution.middleware';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { VercelDomainsService } from './vercel-domains.service';
import { MonthlyActiveStudentService } from './monthly-active-student.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Tenant.name, schema: TenantSchema },
      { name: TenantDomain.name, schema: TenantDomainSchema },
      { name: Course.name, schema: CourseSchema },
      { name: VideoAsset.name, schema: VideoAssetSchema },
      {
        name: MonthlyStudentActivity.name,
        schema: MonthlyStudentActivitySchema,
      },
      { name: MonthlyStudentUsage.name, schema: MonthlyStudentUsageSchema },
    ]),
    MembershipModule,
    ThemeModule,
    UserModule,
    SubscriptionModule,
    forwardRef(() => NotificationModule),
  ],
  controllers: [TenantController],
  providers: [
    TenantRepository,
    TenantService,
    MonthlyActiveStudentService,
    VercelDomainsService,
    CloudflareDomainsService,
    TenantResolutionMiddleware,
  ],
  exports: [
    TenantRepository,
    TenantService,
    MonthlyActiveStudentService,
    VercelDomainsService,
    CloudflareDomainsService,
  ],
})
export class TenantModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantResolutionMiddleware).forRoutes('*');
  }
}
