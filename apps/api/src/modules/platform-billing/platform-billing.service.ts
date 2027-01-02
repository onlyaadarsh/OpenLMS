import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  OrderState,
  PaymentEnvironment,
  PLAN_ENTITLEMENTS,
  ADDITIONAL_STUDENT_PACK,
  PlatformBillingCheckoutInput,
  TenantAccountType,
  TenantPlan,
  getPlanEntitlements,
} from '@openlms/types';
import { PlanCatalogService } from 'src/modules/platform-plans/plan-catalog.service';
import { PaymentGatewayRegistry } from 'src/modules/payment/adapters/payment-gateway.registry';
import {
  GatewayExecutionContext,
  PaymentVerificationResult,
} from 'src/modules/payment/adapters/payment-gateway.interface';
import { toMinorUnits } from 'src/modules/payment/security/currency-utils';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { TenantService } from 'src/modules/tenant/tenant.service';
import { UserRepository } from 'src/modules/user/repository/user.repository';
import { SubscriptionService } from 'src/modules/subscription/subscription.service';
import { PlatformWelcomeEmailService } from './platform-welcome-email.service';
import {
  PlatformSubscriptionOrder,
  PlatformSubscriptionOrderDocument,
} from './schemas/platform-subscription-order.schema';

@Injectable()
export class PlatformBillingService {
  private readonly logger = new Logger(PlatformBillingService.name);

  constructor(
    @InjectModel(PlatformSubscriptionOrder.name)
    private readonly orderModel: Model<PlatformSubscriptionOrderDocument>,
    private readonly gatewayRegistry: PaymentGatewayRegistry,
    private readonly tenantRepository: TenantRepository,
    private readonly tenantService: TenantService,
    private readonly configService: ConfigService,
    @Optional() private readonly userRepository?: UserRepository,
    @Optional() private readonly planCatalogService?: PlanCatalogService,
    @Optional() private readonly subscriptionService?: SubscriptionService,
    @Optional()
    private readonly platformWelcomeEmailService?: PlatformWelcomeEmailService,
  ) {}

  private getConfigString(key: string): string {
    return (
      this.configService.get<string>(key) ||
      process.env[key] ||
      ''
    ).trim();
  }

  private getPlatformMode(): PaymentEnvironment {
    const raw = this.getConfigString('PLATFORM_BILLING_MODE').toLowerCase();
    return raw === 'live' ? PaymentEnvironment.LIVE : PaymentEnvironment.TEST;
  }

  private resolveGatewayCredentials(provider: string): {
    credentials: Record<string, string>;
    webhookSecret?: string;
    configured: boolean;
  } {
    switch (provider.toLowerCase()) {
      case 'cashfree': {
        const clientId = this.getConfigString('PLATFORM_CASHFREE_CLIENT_ID');
        const clientSecret = this.getConfigString('PLATFORM_CASHFREE_CLIENT_SECRET');
        const webhookSecret = this.getConfigString('PLATFORM_CASHFREE_WEBHOOK_SECRET');
        return {
          credentials: { clientId, clientSecret },
          webhookSecret: webhookSecret || clientSecret || undefined,
          configured: Boolean(clientId && clientSecret),
        };
      }
      case 'razorpay': {
        const keyId = this.getConfigString('PLATFORM_RAZORPAY_KEY_ID');
        const keySecret = this.getConfigString('PLATFORM_RAZORPAY_KEY_SECRET');
        const webhookSecret = this.getConfigString('PLATFORM_RAZORPAY_WEBHOOK_SECRET');
        return {
          credentials: { keyId, keySecret },
          webhookSecret: webhookSecret || undefined,
          configured: Boolean(keyId && keySecret),
        };
      }
      case 'stripe': {
        const secretKey = this.getConfigString('PLATFORM_STRIPE_SECRET_KEY');
        const webhookSecret = this.getConfigString('PLATFORM_STRIPE_WEBHOOK_SECRET');
        return {
          credentials: { secretKey },
          webhookSecret: webhookSecret || undefined,
          configured: Boolean(secretKey),
        };
      }
      case 'manual':
      default:
        return {
          credentials: {
            instructions:
              'Sandbox subscription approval enabled. Confirm payment below to activate plan.',
          },
          configured: true,
        };
    }
  }

  private resolveActiveProvider(requested?: string): string {
    if (requested) {
      return requested.toLowerCase();
    }
    const configuredDefault =
      this.getConfigString('PLATFORM_BILLING_PROVIDER').toLowerCase();
    if (configuredDefault) {
      return configuredDefault;
    }
    if (this.resolveGatewayCredentials('cashfree').configured) return 'cashfree';
    if (this.resolveGatewayCredentials('razorpay').configured) return 'razorpay';
    if (this.resolveGatewayCredentials('stripe').configured) return 'stripe';
    return 'manual';
  }

  private buildExecutionContext(provider: string): GatewayExecutionContext {
    const resolved = this.resolveGatewayCredentials(provider);
    if (!resolved.configured) {
      throw new BadRequestException(
        `Platform billing gateway "${provider}" is not configured on the server`,
      );
    }
    return {
      tenantId: 'platform',
      mode: this.getPlatformMode(),
      credentials: resolved.credentials,
      webhookSecret: resolved.webhookSecret,
    };
  }

  async listPlans() {
    const activeProvider = this.resolveActiveProvider();
    const plans = this.planCatalogService
      ? await this.planCatalogService.listPublicPlans()
      : [
          PLAN_ENTITLEMENTS[TenantPlan.DEMO],
          PLAN_ENTITLEMENTS[TenantPlan.STARTER],
          PLAN_ENTITLEMENTS[TenantPlan.PRO],
          PLAN_ENTITLEMENTS[TenantPlan.PLATINUM],
        ];
    return {
      activeProvider,
      plans,
    };
  }

  async createSubscriptionCheckout(
    input: PlatformBillingCheckoutInput,
    userId?: string,
  ) {
    let existingTenant: Record<string, any> | null = null;
    if (input.tenantId) {
      existingTenant = await this.tenantRepository.findByIdLean(input.tenantId);
      if (!existingTenant) {
        throw new NotFoundException('Target academy tenant not found');
      }
    } else if (input.academySlug) {
      const collision = await this.tenantRepository.findBySlugLean(
        input.academySlug,
      );
      if (collision) {
        throw new ConflictException(
          `Academy slug "${input.academySlug}" is already taken`,
        );
      }
    }
    const checkoutOwnerId =
      userId ||
      (existingTenant?.owner_user_id
        ? String(existingTenant.owner_user_id)
        : undefined);
    const existingSubscription = checkoutOwnerId
      ? await this.subscriptionService?.findByOwner(checkoutOwnerId)
      : null;

    const provider = this.resolveActiveProvider(input.provider);
    const adapter = this.gatewayRegistry.getAdapter(provider);
    const context = this.buildExecutionContext(provider);

    const entitlements = this.planCatalogService
      ? await this.planCatalogService.findActivePlan(input.plan)
      : getPlanEntitlements(input.plan);
    if (
      !entitlements ||
      entitlements.isDefault ||
      (entitlements.monthlyPriceInr <= 0 && entitlements.monthlyPriceUsd <= 0)
    ) {
      throw new BadRequestException(
        `Plan "${input.plan}" is not available for paid checkout`,
      );
    }

    const currency = 'INR';
    const billingCycle = input.billingCycle || 'monthly';
    const extraStudentPacks =
      input.extraStudentPacks ??
      Number(existingSubscription?.extra_student_packs || 0);
    const baseAmount =
      billingCycle === 'annual'
        ? entitlements.annualPriceInr
        : entitlements.monthlyPriceInr;
    const addOnMonths = billingCycle === 'annual' ? 12 : 1;
    const addOnAmount =
      extraStudentPacks *
      ADDITIONAL_STUDENT_PACK.monthlyPriceInr *
      addOnMonths;
    const taxableAmount = baseAmount + addOnAmount;
    const gstAmount = Math.round(taxableAmount * 0.18 * 100) / 100;
    const amount = taxableAmount + gstAmount;
    const amountMinor = toMinorUnits(amount, currency);
    const orderId = new Types.ObjectId().toHexString();

    const isProd = this.getConfigString('NODE_ENV') === 'production';
    const saasAppBase = (
      this.getConfigString('PLATFORM_APP_URL') ||
      (!isProd
        ? this.getConfigString('CLIENT_HOMEPAGE') || 'http://localhost:3000'
        : `https://app.${this.getConfigString('PLATFORM_BASE_DOMAIN') || 'classroot.in'}`)
    ).replace(/\/$/, '');
    const apiPublic = (
      this.getConfigString('API_PUBLIC_URL') ||
      'http://localhost:4000'
    ).replace(/\/$/, '');

    const defaultTargetPath = existingTenant ? '/workspace' : '/onboarding';
    const returnUrl =
      input.returnUrl ||
      `${saasAppBase}${defaultTargetPath}?billingOrderId=${orderId}&plan=${entitlements.plan}`;
    const cancelUrl = `${saasAppBase}/workspace?billingCancelled=1`;
    const callbackUrl = `${apiPublic}/api/v1/platform-billing/webhook/${provider}`;

    const checkoutResult = await adapter.createCheckout({
      orderId,
      courseId: `plan:${entitlements.plan}`,
      courseTitle: `ClassRoot ${entitlements.label} Plan`,
      amount,
      amountMinor,
      currency,
      invoiceNumber: `CR-${orderId.slice(-8).toUpperCase()}`,
      customerEmail: input.customerEmail,
      returnUrl,
      cancelUrl,
      callbackUrl,
      context,
    });

    const createdOrder = await this.orderModel.create({
      order_id: orderId,
      ...(existingTenant
        ? { tenant_id: new Types.ObjectId(String(existingTenant._id)) }
        : {}),
      ...(checkoutOwnerId && Types.ObjectId.isValid(checkoutOwnerId)
        ? { user_id: new Types.ObjectId(checkoutOwnerId) }
        : {}),
      target_plan: entitlements.plan,
      billing_cycle: billingCycle,
      extra_student_packs: extraStudentPacks,
      academy_name:
        input.academyName ||
        (existingTenant ? String(existingTenant.name) : undefined),
      academy_slug:
        input.academySlug ||
        (existingTenant ? String(existingTenant.slug) : undefined),
      customer_email: input.customerEmail.toLowerCase(),
      customer_name: input.customerName,
      provider,
      provider_order_id: checkoutResult.providerOrderId,
      amount,
      base_amount: taxableAmount,
      gst_amount: gstAmount,
      amount_minor: amountMinor,
      currency,
      status:
        checkoutResult.initialStatus === OrderState.PAID
          ? 'completed'
          : 'pending',
    });

    return {
      orderId: createdOrder.order_id,
      plan: input.plan,
      amount,
      currency,
      provider,
      action: checkoutResult.action,
    };
  }

  private async fulfillCompletedOrder(
    order: PlatformSubscriptionOrderDocument,
    actorUserId?: string,
  ) {
    if (order.provisioned && order.tenant_id) {
      const existingTenant = await this.tenantRepository.findByIdLean(
        String(order.tenant_id),
      );
      return {
        orderId: order.order_id,
        status: order.status,
        provisioned: true,
        tenantId: String(order.tenant_id),
        slug: existingTenant?.slug || order.academy_slug,
        plan: order.target_plan,
      };
    }

    const periodStart = new Date();
    const periodEnd = new Date(periodStart);
    if (order.billing_cycle === 'annual') {
      periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1);
    } else {
      periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);
    }
    const expiresAt = periodEnd;

    await this.sendWelcomeEmailOnce(order, periodEnd);

    let ownerId =
      actorUserId || (order.user_id ? String(order.user_id) : undefined);
    if (
      !ownerId &&
      order.tenant_id &&
      typeof this.tenantRepository.findByIdLean === 'function'
    ) {
      const tenant = await this.tenantRepository.findByIdLean(
        String(order.tenant_id),
      );
      if (tenant?.owner_user_id) ownerId = String(tenant.owner_user_id);
    }
    if (!ownerId && order.customer_email && this.userRepository) {
      const matchedUser = await this.userRepository.findByEmailLean(
        order.customer_email,
      );
      if (matchedUser?._id) {
        ownerId = String(matchedUser._id);
      }
    }

    if (ownerId) {
      await this.subscriptionService?.activatePaidTerm({
        ownerId,
        planId: order.target_plan,
        billingCycle: order.billing_cycle || 'monthly',
        extraStudentPacks: Number(order.extra_student_packs || 0),
        startsAt: periodStart,
        endsAt: periodEnd,
        orderId: order.order_id,
      });
      if (
        this.userRepository &&
        typeof this.userRepository.updateEntitledPlan === 'function'
      ) {
        await this.userRepository.updateEntitledPlan(
          ownerId,
          order.target_plan,
          expiresAt,
        );
      }
      if (
        this.userRepository &&
        typeof this.tenantService.syncOwnerTenantsPlan === 'function'
      ) {
        await this.tenantService.syncOwnerTenantsPlan(
          ownerId,
          order.target_plan,
          expiresAt,
        );
      }
    }

    if (order.tenant_id) {
      const updated = await this.tenantService.applyPlanChange(
        String(order.tenant_id),
        order.target_plan,
        expiresAt,
      );
      order.provisioned = true;
      await order.save();
      return {
        orderId: order.order_id,
        status: order.status,
        provisioned: true,
        tenantId: String(updated._id),
        slug: updated.slug,
        plan: updated.plan,
        nextRoute: '/workspace',
      };
    }

    if (ownerId && order.academy_slug) {
      const { tenant } = await this.tenantService.createTenant(
        ownerId,
        {
          name: order.academy_name || order.academy_slug,
          slug: order.academy_slug,
          accountType: TenantAccountType.INDIVIDUAL,
        },
        {
          plan: order.target_plan,
        },
      );
      order.tenant_id = tenant._id;
      order.user_id = new Types.ObjectId(ownerId);
      order.provisioned = true;
      await order.save();
      return {
        orderId: order.order_id,
        status: order.status,
        provisioned: true,
        tenantId: String(tenant._id),
        slug: tenant.slug,
        plan: tenant.plan,
        nextRoute: `/${tenant.slug}/studio`,
      };
    }

    if (ownerId) {
      order.user_id = new Types.ObjectId(ownerId);
      order.provisioned = true;
      await order.save();
      return {
        orderId: order.order_id,
        status: order.status,
        provisioned: true,
        plan: order.target_plan,
        nextRoute: '/onboarding',
      };
    }

    return {
      orderId: order.order_id,
      status: order.status,
      provisioned: false,
      requiresLoginClaim: true,
      plan: order.target_plan,
    };
  }

  async verifySubscriptionPayment(
    orderId: string,
    payload: Record<string, unknown>,
    actorUserId?: string,
  ) {
    const order = await this.orderModel.findOne({ order_id: orderId });
    if (!order) {
      throw new NotFoundException('Platform subscription order not found');
    }

    if (order.status === 'completed') {
      return this.fulfillCompletedOrder(order, actorUserId);
    }

    const adapter = this.gatewayRegistry.getAdapter(order.provider);
    const context = this.buildExecutionContext(order.provider);

    const verification: PaymentVerificationResult =
      order.provider === 'manual'
        ? {
            verified: true,
            status: OrderState.PAID,
            providerOrderId: order.provider_order_id,
            providerPaymentId: `manual_${order.order_id}`,
          }
        : await adapter.verifyPayment({
            orderId: order.order_id,
            providerOrderId: order.provider_order_id,
            expectedAmount: order.amount,
            expectedAmountMinor: order.amount_minor,
            expectedCurrency: order.currency,
            payload,
            context,
          });

    if (!verification.verified || verification.status !== OrderState.PAID) {
      order.status =
        verification.status === OrderState.FAILED ? 'failed' : 'pending';
      order.failure_reason = verification.failureReason;
      await order.save();
      return {
        orderId: order.order_id,
        status: order.status,
        provisioned: false,
        failureReason: verification.failureReason,
      };
    }

    order.status = 'completed';
    order.completed_at = new Date();
    order.provider_payment_id = verification.providerPaymentId;
    await order.save();

    return this.fulfillCompletedOrder(order, actorUserId);
  }

  async claimCompletedOrder(userId: string, orderId: string) {
    const order = await this.orderModel.findOne({ order_id: orderId });
    if (!order) {
      throw new NotFoundException('Platform subscription order not found');
    }
    if (order.status !== 'completed') {
      throw new BadRequestException(
        'Subscription payment has not completed yet',
      );
    }
    if (order.user_id && String(order.user_id) !== userId) {
      throw new ForbiddenException(
        'This subscription order belongs to a different account',
      );
    }
    return this.fulfillCompletedOrder(order, userId);
  }

  async handleWebhook(
    provider: string,
    rawBody: Buffer,
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const adapter = this.gatewayRegistry.getAdapter(provider);
    if (!adapter.verifyWebhook) {
      throw new BadRequestException(
        `Provider "${provider}" does not support webhook events`,
      );
    }
    const context = this.buildExecutionContext(provider);
    const event = await adapter.verifyWebhook({
      rawBody,
      payload,
      headers,
      context,
    });

    if (!event.verified) {
      throw new BadRequestException('Invalid platform webhook signature');
    }

    const order = event.orderId
      ? await this.orderModel.findOne({ order_id: event.orderId })
      : event.providerOrderId
        ? await this.orderModel.findOne({
            provider_order_id: event.providerOrderId,
          })
        : null;

    if (!order) {
      this.logger.warn(
        `Platform webhook ${provider} received for unknown order (${event.orderId || event.providerOrderId})`,
      );
      return { received: true, matched: false };
    }

    if (event.status === OrderState.PAID && order.status !== 'completed') {
      order.status = 'completed';
      order.completed_at = new Date();
      order.provider_payment_id = event.providerPaymentId;
      await order.save();
    } else if (
      event.status === OrderState.FAILED &&
      order.status === 'pending'
    ) {
      order.status = 'failed';
      order.failure_reason = event.failureReason;
      await order.save();
    }

    if (order.status === 'completed') {
      const fulfilled = await this.fulfillCompletedOrder(order);
      return { received: true, matched: true, ...fulfilled };
    }

    return { received: true, matched: true, status: order.status };
  }

  private async sendWelcomeEmailOnce(
    order: PlatformSubscriptionOrderDocument,
    periodEnd: Date,
  ): Promise<void> {
    if (!this.platformWelcomeEmailService) return;
    if (order.welcome_email_sent_at) return;

    let claimed = false;
    if (typeof this.orderModel.findOneAndUpdate === 'function' && order._id) {
      const updated = await this.orderModel.findOneAndUpdate(
        {
          _id: order._id,
          welcome_email_sent_at: { $exists: false },
        },
        { $set: { welcome_email_sent_at: new Date() } },
        { new: true },
      );
      if (!updated) {
        return;
      }
      claimed = true;
    }

    try {
      const entitlements = this.planCatalogService
        ? await this.planCatalogService.getPlanEntitlements(order.target_plan)
        : getPlanEntitlements(order.target_plan);
      const res = await this.platformWelcomeEmailService.sendWelcomeEmail({
        to: order.customer_email,
        customerName: order.customer_name,
        planName: entitlements?.label || order.target_plan,
        billingCycle: order.billing_cycle || 'monthly',
        amount: order.amount,
        currency: order.currency,
        orderId: order.order_id,
        periodEnd,
      });
      if (!res.sent && res.skipped && claimed && order._id) {
        await this.orderModel
          .updateOne(
            { _id: order._id },
            { $unset: { welcome_email_sent_at: '' } },
          )
          .catch(() => undefined);
      } else if (res.sent && !claimed) {
        order.welcome_email_sent_at = new Date();
      }
    } catch (error) {
      if (claimed && order._id && typeof this.orderModel.updateOne === 'function') {
        await this.orderModel
          .updateOne(
            { _id: order._id },
            { $unset: { welcome_email_sent_at: '' } },
          )
          .catch(() => undefined);
      }
      this.logger.warn(
        `Failed to send platform welcome email for order ${order.order_id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
