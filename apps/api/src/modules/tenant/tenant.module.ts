import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MembershipModule } from '../membership/membership.module';
import { ThemeModule } from '../theme/theme.module';
import { TenantRepository } from './repository/tenant.repository';
import {
  TenantDomain,
  TenantDomainSchema,
} from './schemas/tenant-domain.schema';
import { Tenant, TenantSchema } from './schemas/tenant.schema';
import { TenantResolutionMiddleware } from './tenant-resolution.middleware';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Tenant.name, schema: TenantSchema },
      { name: TenantDomain.name, schema: TenantDomainSchema },
    ]),
    MembershipModule,
    ThemeModule,
  ],
  controllers: [TenantController],
  providers: [TenantRepository, TenantService, TenantResolutionMiddleware],
  exports: [TenantRepository, TenantService],
})
export class TenantModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantResolutionMiddleware).forRoutes('*');
  }
}
