import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../course/schema/course.schema';
import { MembershipModule } from '../membership/membership.module';
import { ThemeModule } from '../theme/theme.module';
import { UserModule } from '../user/user.module';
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

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Tenant.name, schema: TenantSchema },
      { name: TenantDomain.name, schema: TenantDomainSchema },
      { name: Course.name, schema: CourseSchema },
      { name: VideoAsset.name, schema: VideoAssetSchema },
    ]),
    MembershipModule,
    ThemeModule,
    UserModule,
  ],
  controllers: [TenantController],
  providers: [
    TenantRepository,
    TenantService,
    VercelDomainsService,
    CloudflareDomainsService,
    TenantResolutionMiddleware,
  ],
  exports: [
    TenantRepository,
    TenantService,
    VercelDomainsService,
    CloudflareDomainsService,
  ],
})
export class TenantModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantResolutionMiddleware).forRoutes('*');
  }
}
