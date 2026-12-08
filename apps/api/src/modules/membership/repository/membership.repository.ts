import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MembershipStatus, TenantRole } from '@openlms/types';
import {
  TenantMembership,
  TenantMembershipDocument,
} from '../schemas/tenant-membership.schema';

@Injectable()
export class MembershipRepository {
  constructor(
    @InjectModel(TenantMembership.name)
    private readonly membershipModel: Model<TenantMembershipDocument>,
  ) {}

  async findByTenantAndUser(
    tenantId: string,
    userId: string,
  ): Promise<TenantMembershipDocument | null> {
    return this.membershipModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        user_id: new Types.ObjectId(userId),
      })
      .setOptions({ bypassTenantCheck: true });
  }

  async createMembership(data: {
    tenantId: string;
    userId: string;
    roles: TenantRole[];
    status: MembershipStatus;
  }): Promise<TenantMembershipDocument> {
    return this.membershipModel.create({
      tenant_id: new Types.ObjectId(data.tenantId),
      user_id: new Types.ObjectId(data.userId),
      roles: data.roles,
      status: data.status,
      joined_at: new Date(),
    });
  }

  async findAllByUser(userId: string): Promise<TenantMembershipDocument[]> {
    return this.membershipModel
      .find({ user_id: new Types.ObjectId(userId) })
      .setOptions({ bypassTenantCheck: true })
      .exec();
  }

  async findMembersWithUser(tenantId: string): Promise<Array<Record<string, any>>> {
    return this.membershipModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .populate('user_id', 'first_name last_name email profile_picture_url')
      .lean()
      .exec();
  }

  async updateRoles(
    tenantId: string,
    userId: string,
    roles: TenantRole[],
  ): Promise<TenantMembershipDocument | null> {
    return this.membershipModel.findOneAndUpdate(
      {
        tenant_id: new Types.ObjectId(tenantId),
        user_id: new Types.ObjectId(userId),
      },
      { $set: { roles } },
      { new: true },
    );
  }
}
