import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BillingCycle } from '@openlms/types';
import {
  TenantSubscription,
  TenantSubscriptionDocument,
} from './schemas/tenant-subscription.schema';

@Injectable()
export class SubscriptionService {
  constructor(
    @InjectModel(TenantSubscription.name)
    private readonly subscriptionModel: Model<TenantSubscriptionDocument>,
  ) {}

  async findByOwner(ownerId: string): Promise<Record<string, any> | null> {
    if (!Types.ObjectId.isValid(ownerId)) return null;
    return this.subscriptionModel
      .findOne({ account_owner_id: new Types.ObjectId(ownerId) })
      .lean();
  }

  async activatePaidTerm(input: {
    ownerId: string;
    planId: string;
    billingCycle: BillingCycle;
    extraStudentPacks: number;
    startsAt: Date;
    endsAt: Date;
    orderId: string;
  }): Promise<void> {
    if (!Types.ObjectId.isValid(input.ownerId)) return;
    await this.subscriptionModel.updateOne(
      { account_owner_id: new Types.ObjectId(input.ownerId) },
      {
        $set: {
          plan_id: input.planId,
          billing_cycle: input.billingCycle,
          status: 'active',
          extra_student_packs: input.extraStudentPacks,
          current_period_start: input.startsAt,
          current_period_end: input.endsAt,
          grace_period_ends_at: null,
          latest_order_id: input.orderId,
        },
      },
      { upsert: true },
    );
  }

  async setGracePeriodIfMissing(
    ownerId: string,
    gracePeriodEndsAt: Date,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(ownerId)) return;
    await this.subscriptionModel.updateOne(
      {
        account_owner_id: new Types.ObjectId(ownerId),
        $or: [
          { grace_period_ends_at: null },
          { grace_period_ends_at: { $exists: false } },
        ],
      },
      { $set: { grace_period_ends_at: gracePeriodEndsAt } },
    );
  }
}
