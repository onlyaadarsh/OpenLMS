import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MembershipRepository } from './repository/membership.repository';
import {
  TenantMembership,
  TenantMembershipSchema,
} from './schemas/tenant-membership.schema';
import { MembershipService } from './membership.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TenantMembership.name, schema: TenantMembershipSchema },
    ]),
  ],
  providers: [MembershipRepository, MembershipService],
  exports: [MembershipRepository, MembershipService],
})
export class MembershipModule {}
