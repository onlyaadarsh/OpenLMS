import { Types } from 'mongoose';
import { TenantPlan } from '@openlms/types';
import { MonthlyActiveStudentService } from './monthly-active-student.service';

describe('MonthlyActiveStudentService', () => {
  const tenantId = new Types.ObjectId().toHexString();
  const ownerId = new Types.ObjectId().toHexString();
  const studentId = new Types.ObjectId().toHexString();

  function makeService(used: number) {
    const activityModel = {
      updateOne: jest.fn().mockResolvedValue({ upsertedCount: 1 }),
      countDocuments: jest.fn().mockResolvedValue(used),
    };
    const usageModel = {
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      findOne: jest
        .fn()
        .mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    };
    const tenantRepository = {
      findByIdLean: jest.fn().mockResolvedValue({
        _id: tenantId,
        owner_user_id: ownerId,
        plan: TenantPlan.STARTER,
      }),
    };
    const planCatalogService = {
      getPlanEntitlements: jest.fn().mockResolvedValue({
        plan: TenantPlan.STARTER,
        label: 'Starter',
        maxActiveStudentsPerMonth: 250,
      }),
      getDefaultPlanKey: jest.fn().mockResolvedValue('free'),
    };
    const subscriptionService = {
      findByOwner: jest.fn().mockResolvedValue({
        status: 'active',
        plan_id: 'starter',
        current_period_end: new Date(Date.now() + 86400000),
        extra_student_packs: 0,
      }),
      setGracePeriodIfMissing: jest.fn().mockResolvedValue(undefined),
    };
    const cacheService = { addToSet: jest.fn().mockResolvedValue(true) };
    const service = new MonthlyActiveStudentService(
      activityModel as any,
      usageModel as any,
      tenantRepository as any,
      planCatalogService as any,
      subscriptionService as any,
      cacheService as any,
    );
    return {
      service,
      activityModel,
      usageModel,
      cacheService,
      subscriptionService,
    };
  }

  it('writes unique monthly activity and warns at 80% without blocking login', async () => {
    const { service, activityModel, usageModel, cacheService } =
      makeService(200);

    await expect(
      service.recordStudentLogin(tenantId, studentId),
    ).resolves.toBeUndefined();

    expect(cacheService.addToSet).toHaveBeenCalledWith(
      `mau:${tenantId}:${new Date().getUTCFullYear()}-${String(
        new Date().getUTCMonth() + 1,
      ).padStart(2, '0')}`,
      studentId,
      expect.any(Number),
    );
    expect(activityModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ month_key: expect.any(String) }),
      expect.objectContaining({ $setOnInsert: expect.any(Object) }),
      { upsert: true },
    );
    expect(usageModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ month_key: expect.any(String) }),
      expect.objectContaining({
        $set: expect.objectContaining({
          quota_warning_level: 80,
          active_students_used: 200,
        }),
      }),
      { upsert: true },
    );
  });

  it('starts a 72-hour grace period at 100% and deduplicates concurrent login inserts', async () => {
    const { service, activityModel, usageModel, subscriptionService } =
      makeService(250);
    activityModel.updateOne.mockRejectedValueOnce({ code: 11000 });

    await service.recordStudentLogin(tenantId, studentId);

    const warningUpdate = usageModel.updateOne.mock.calls.find(
      ([, update]) => update.$set?.quota_warning_level === 100,
    );
    expect(warningUpdate).toBeDefined();
    const gracePeriodEndsAt = warningUpdate?.[1].$set
      .grace_period_ends_at as Date;
    expect(gracePeriodEndsAt.getTime()).toBeGreaterThanOrEqual(
      Date.now() + 72 * 60 * 60 * 1000 - 1000,
    );
    expect(subscriptionService.setGracePeriodIfMissing).toHaveBeenCalledWith(
      ownerId,
      gracePeriodEndsAt,
    );
  });
});
