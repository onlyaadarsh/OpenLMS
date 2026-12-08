import { Injectable, NotFoundException } from '@nestjs/common';
import { MembershipStatus, TenantRole } from '@openlms/types';
import { MembershipRepository } from './repository/membership.repository';
import { TenantMembershipDocument } from './schemas/tenant-membership.schema';

@Injectable()
export class MembershipService {
  constructor(private readonly membershipRepository: MembershipRepository) {}

  async ensureMembership(params: {
    tenantId: string;
    userId: string;
    roles?: TenantRole[];
    status?: MembershipStatus;
  }): Promise<TenantMembershipDocument> {
    const existing = await this.membershipRepository.findByTenantAndUser(
      params.tenantId,
      params.userId,
    );

    if (existing) {
      return existing;
    }

    return this.membershipRepository.createMembership({
      tenantId: params.tenantId,
      userId: params.userId,
      roles: params.roles?.length ? params.roles : [TenantRole.LEARNER],
      status: params.status ?? MembershipStatus.ACTIVE,
    });
  }

  async getMembership(
    tenantId: string,
    userId: string,
  ): Promise<TenantMembershipDocument | null> {
    return this.membershipRepository.findByTenantAndUser(tenantId, userId);
  }

  async listUserMemberships(
    userId: string,
  ): Promise<TenantMembershipDocument[]> {
    return this.membershipRepository.findAllByUser(userId);
  }

  async listTenantMembers(tenantId: string) {
    return this.membershipRepository.findMembersWithUser(tenantId);
  }

  async updateMemberRoles(
    tenantId: string,
    userId: string,
    roles: TenantRole[],
  ): Promise<TenantMembershipDocument> {
    const updated = await this.membershipRepository.updateRoles(
      tenantId,
      userId,
      roles,
    );

    if (!updated) {
      throw new NotFoundException('Tenant membership not found');
    }

    return updated;
  }
}
