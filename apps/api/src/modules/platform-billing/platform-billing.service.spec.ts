import {
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  OrderState,
  TenantAccountType,
  TenantPlan,
} from '@openlms/types';
import { PlatformBillingService } from './platform-billing.service';

describe('PlatformBillingService', () => {
  it('lists all 4 plans with entitlements and rejects duplicate academy slugs on checkout', async () => {
    const service = new PlatformBillingService(
      {} as any,
      {} as any,
      { findBySlugLean: jest.fn(async () => ({ _id: new Types.ObjectId() })) } as any,
      {} as any,
      new ConfigService({}),
    );

    const catalog = await service.listPlans();
    expect(catalog.plans.map((p) => p.plan)).toEqual([
      TenantPlan.FREE,
      TenantPlan.STARTER,
      TenantPlan.PRO,
      TenantPlan.SCALE,
    ]);

    await expect(
      service.createSubscriptionCheckout({
        plan: TenantPlan.PRO,
        academyName: 'Taken Academy',
        academySlug: 'taken-academy',
        customerEmail: 'founder@classroot.in',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('upgrades an existing tenant plan via verified webhook and triggers applyPlanChange', async () => {
    const tenantId = new Types.ObjectId();
    const orderDoc: any = {
      order_id: 'ord_1',
      tenant_id: tenantId,
      target_plan: TenantPlan.PRO,
      academy_slug: 'thecoder',
      provider: 'cashfree',
      amount: 2999,
      amount_minor: 299900,
      currency: 'INR',
      status: 'pending',
      provisioned: false,
      save: jest.fn(async function (this: any) {
        return this;
      }),
    };

    const orderModelMock: any = {
      findOne: jest.fn(async () => orderDoc),
    };
    const registryMock: any = {
      getAdapter: jest.fn(() => ({
        verifyWebhook: jest.fn(async () => ({
          verified: true,
          eventId: 'evt_cf_1',
          orderId: 'ord_1',
          providerPaymentId: 'pay_cf_1',
          status: OrderState.PAID,
        })),
      })),
    };
    const tenantServiceMock: any = {
      applyPlanChange: jest.fn(async () => ({
        _id: tenantId,
        slug: 'thecoder',
        plan: TenantPlan.PRO,
      })),
    };

    const service = new PlatformBillingService(
      orderModelMock,
      registryMock,
      {} as any,
      tenantServiceMock,
      new ConfigService({
        PLATFORM_CASHFREE_CLIENT_ID: 'cf_id',
        PLATFORM_CASHFREE_CLIENT_SECRET: 'cf_secret',
      }),
    );

    const res = await service.handleWebhook(
      'cashfree',
      Buffer.from('{}'),
      {},
      {},
    );

    expect(res).toMatchObject({
      received: true,
      matched: true,
      provisioned: true,
      slug: 'thecoder',
      plan: TenantPlan.PRO,
    });
    expect(tenantServiceMock.applyPlanChange).toHaveBeenCalledWith(
      String(tenantId),
      TenantPlan.PRO,
      expect.any(Date),
    );
    expect(orderDoc.provisioned).toBe(true);
  });

  it('allows authenticated claim of a completed landing checkout order into a new Platinum academy', async () => {
    const ownerId = new Types.ObjectId().toHexString();
    const otherUserId = new Types.ObjectId().toHexString();
    const newTenantId = new Types.ObjectId();

    const orderDoc: any = {
      order_id: 'ord_land_1',
      target_plan: TenantPlan.PLATINUM,
      academy_name: 'Elite Academy',
      academy_slug: 'elite-academy',
      provider: 'manual',
      amount: 6999,
      amount_minor: 699900,
      currency: 'INR',
      status: 'completed',
      provisioned: false,
      save: jest.fn(async function (this: any) {
        return this;
      }),
    };

    const tenantServiceMock: any = {
      createTenant: jest.fn(async () => ({
        tenant: {
          _id: newTenantId,
          slug: 'elite-academy',
          plan: TenantPlan.PLATINUM,
        },
      })),
    };

    const service = new PlatformBillingService(
      { findOne: jest.fn(async () => orderDoc) } as any,
      {} as any,
      {} as any,
      tenantServiceMock,
      new ConfigService({}),
    );

    const claimed = await service.claimCompletedOrder(ownerId, 'ord_land_1');
    expect(claimed).toMatchObject({
      provisioned: true,
      slug: 'elite-academy',
      plan: TenantPlan.PLATINUM,
    });
    expect(tenantServiceMock.createTenant).toHaveBeenCalledWith(
      ownerId,
      {
        name: 'Elite Academy',
        slug: 'elite-academy',
        accountType: TenantAccountType.INDIVIDUAL,
      },
      { plan: TenantPlan.PLATINUM },
    );

    await expect(
      service.claimCompletedOrder(otherUserId, 'ord_land_1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('sends platform welcome email once per completed order via server-side config', async () => {
    const orderId = new Types.ObjectId();
    const orderDoc: any = {
      _id: orderId,
      order_id: 'ord_welcome_1',
      target_plan: TenantPlan.STARTER,
      billing_cycle: 'monthly',
      customer_email: 'owner@academy.in',
      customer_name: 'Ada Lovelace',
      provider: 'manual',
      amount: 999,
      amount_minor: 99900,
      currency: 'INR',
      status: 'completed',
      provisioned: false,
      save: jest.fn(async function (this: any) {
        return this;
      }),
    };

    let welcomeClaimed = false;
    const orderModelMock: any = {
      findOne: jest.fn(async () => orderDoc),
      findOneAndUpdate: jest.fn(async () => {
        if (welcomeClaimed) return null;
        welcomeClaimed = true;
        return { ...orderDoc, welcome_email_sent_at: new Date() };
      }),
      updateOne: jest.fn(async () => ({ modifiedCount: 1 })),
    };

    const welcomeEmailMock: any = {
      sendWelcomeEmail: jest.fn(async () => ({ sent: true })),
    };

    const service = new PlatformBillingService(
      orderModelMock,
      {} as any,
      {} as any,
      {} as any,
      new ConfigService({}),
      undefined,
      undefined,
      undefined,
      welcomeEmailMock,
    );

    await service.verifySubscriptionPayment('ord_welcome_1', {});
    await service.verifySubscriptionPayment('ord_welcome_1', {});

    expect(welcomeEmailMock.sendWelcomeEmail).toHaveBeenCalledTimes(1);
    expect(welcomeEmailMock.sendWelcomeEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'owner@academy.in',
        customerName: 'Ada Lovelace',
        orderId: 'ord_welcome_1',
        amount: 999,
        currency: 'INR',
      }),
    );
  });
});
