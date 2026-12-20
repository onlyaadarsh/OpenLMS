import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { NotificationService } from '../notification/notification.service';
import { UserRepository } from '../user/repository/user.repository';
import { CacheService } from '../cache/cache.service';
import { PlanCatalogService } from '../platform-plans/plan-catalog.service';
import { SubscriptionService } from '../subscription/subscription.service';
import { TenantRepository } from './repository/tenant.repository';
import {
  MonthlyStudentActivity,
  MonthlyStudentActivityDocument,
} from './schemas/monthly-student-activity.schema';
import {
  MonthlyStudentUsage,
  MonthlyStudentUsageDocument,
} from './schemas/monthly-student-usage.schema';

const MONTH_SECONDS = 32 * 24 * 60 * 60;

@Injectable()
export class MonthlyActiveStudentService {
  private readonly logger = new Logger(MonthlyActiveStudentService.name);

  constructor(
    @InjectModel(MonthlyStudentActivity.name)
    private readonly activityModel: Model<MonthlyStudentActivityDocument>,
    @InjectModel(MonthlyStudentUsage.name)
    private readonly usageModel: Model<MonthlyStudentUsageDocument>,
    private readonly tenantRepository: TenantRepository,
    private readonly planCatalogService: PlanCatalogService,
    private readonly subscriptionService: SubscriptionService,
    @Optional() private readonly cacheService?: CacheService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly userRepository?: UserRepository,
  ) {}

  private getCurrentMonthKey(date = new Date()): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
      2,
      '0',
    )}`;
  }

  async recordStudentLogin(tenantId: string, studentId: string): Promise<void> {
    if (
      !Types.ObjectId.isValid(tenantId) ||
      !Types.ObjectId.isValid(studentId)
    ) {
      return;
    }

    const monthKey = this.getCurrentMonthKey();
    const redisKey = `mau:${tenantId}:${monthKey}`;
    await this.cacheService?.addToSet(redisKey, studentId, MONTH_SECONDS);

    try {
      await this.activityModel.updateOne(
        {
          tenant_id: new Types.ObjectId(tenantId),
          month_key: monthKey,
          student_id: new Types.ObjectId(studentId),
        },
        {
          $setOnInsert: {
            tenant_id: new Types.ObjectId(tenantId),
            month_key: monthKey,
            student_id: new Types.ObjectId(studentId),
          },
        },
        { upsert: true },
      );
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
    }

    const used = await this.activityModel.countDocuments({
      tenant_id: new Types.ObjectId(tenantId),
      month_key: monthKey,
    });
    await this.usageModel.updateOne(
      {
        tenant_id: new Types.ObjectId(tenantId),
        month_key: monthKey,
      },
      { $set: { active_students_used: used } },
      { upsert: true },
    );
    await this.updateWarningState(tenantId, monthKey, used);
  }

  async getUsage(tenantId: string): Promise<{
    used: number;
    quotaWarningLevel: 0 | 80 | 100;
    gracePeriodEndsAt?: Date;
  }> {
    const monthKey = this.getCurrentMonthKey();
    const [used, state] = await Promise.all([
      this.activityModel.countDocuments({
        tenant_id: new Types.ObjectId(tenantId),
        month_key: monthKey,
      }),
      this.usageModel
        .findOne({
          tenant_id: new Types.ObjectId(tenantId),
          month_key: monthKey,
        })
        .lean(),
    ]);
    return {
      used,
      quotaWarningLevel: (state?.quota_warning_level as 0 | 80 | 100) || 0,
      ...(state?.grace_period_ends_at
        ? { gracePeriodEndsAt: new Date(state.grace_period_ends_at) }
        : {}),
    };
  }

  private async updateWarningState(
    tenantId: string,
    monthKey: string,
    used: number,
  ): Promise<void> {
    const tenant = await this.tenantRepository.findByIdLean(tenantId);
    if (!tenant) return;
    const subscription = await this.subscriptionService.findByOwner(
      String(tenant.owner_user_id),
    );
    const subscriptionEnd = subscription?.current_period_end
      ? new Date(subscription.current_period_end)
      : null;
    const subscriptionIsActive =
      ['active', 'cancelled'].includes(String(subscription?.status)) &&
      (!subscriptionEnd || subscriptionEnd.getTime() > Date.now());
    const plan = await this.planCatalogService.getPlanEntitlements(
      subscriptionIsActive
        ? String(subscription?.plan_id)
        : await this.planCatalogService.getDefaultPlanKey(),
    );
    const limit =
      plan.maxActiveStudentsPerMonth +
      (subscriptionIsActive
        ? Number(subscription?.extra_student_packs || 0)
        : 0) *
        1000;
    const warningLevel: 0 | 80 | 100 =
      used >= limit ? 100 : used >= Math.ceil(limit * 0.8) ? 80 : 0;
    if (!warningLevel) return;

    const now = new Date();
    const update: Record<string, unknown> = {
      $set: {
        active_students_used: used,
        quota_warning_level: warningLevel,
      },
    };
    const state = await this.usageModel
      .findOne({ tenant_id: new Types.ObjectId(tenantId), month_key: monthKey })
      .lean();
    const isFirst100Crossing =
      warningLevel === 100 && !state?.grace_period_ends_at;
    const gracePeriodEndsAt = isFirst100Crossing
      ? new Date(now.getTime() + 72 * 60 * 60 * 1000)
      : undefined;
    if (gracePeriodEndsAt) {
      update.$set = {
        ...(update.$set as Record<string, unknown>),
        grace_period_ends_at: gracePeriodEndsAt,
      };
    }
    await this.usageModel.updateOne(
      { tenant_id: new Types.ObjectId(tenantId), month_key: monthKey },
      update,
      { upsert: true },
    );
    if (gracePeriodEndsAt) {
      await this.subscriptionService.setGracePeriodIfMissing(
        String(tenant.owner_user_id),
        gracePeriodEndsAt,
      );
    }
    const notificationField =
      warningLevel === 80 ? 'notified_at_80' : 'notified_at_100';
    const claimed = await this.usageModel.updateOne(
      {
        tenant_id: new Types.ObjectId(tenantId),
        month_key: monthKey,
        [notificationField]: { $exists: false },
      },
      { $set: { [notificationField]: now } },
    );
    if (claimed.modifiedCount > 0) {
      this.logger.warn(
        `Academy ${tenantId} reached ${warningLevel}% of its monthly active-student allowance (${used}/${limit}).`,
      );
      const owner = await this.userRepository?.findByIdLean(
        String(tenant.owner_user_id),
      );
      if (owner?.email && this.notificationService) {
        await this.notificationService.sendPlanQuotaWarningEmail(
          tenantId,
          String(owner.email),
          warningLevel,
          used,
          limit,
        );
      }
    }
  }
}
