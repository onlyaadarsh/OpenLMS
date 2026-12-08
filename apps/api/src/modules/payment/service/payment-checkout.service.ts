import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import {
  CouponDiscountType,
  CourseAccessType,
  CoursePublishStatus,
  CreateCheckoutInput,
  CreateCouponInput,
  ManualOrderResolutionInput,
  OrderState,
  VerifyPaymentInput,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { CourseRepository } from 'src/modules/course/repository/course.repository';
import { EnrollmentService } from 'src/modules/enrollment/enrollment.service';
import { NotificationService } from 'src/modules/notification/notification.service';
import { UserRepository } from 'src/modules/user/repository/user.repository';
import { PaymentGatewayRegistry } from '../adapters/payment-gateway.registry';
import { PaymentRepository } from '../repository/payment.repository';
import { OrderDocument } from '../schemas/order.schema';
import { roundCurrencyAmount, toMinorUnits } from '../security/currency-utils';
import { PaymentConfigService } from './payment-config.service';

const WEBHOOK_IDEMPOTENCY_TTL_SECONDS = 86_400; // 24 hours

@Injectable()
export class PaymentCheckoutService {
  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly paymentConfigService: PaymentConfigService,
    private readonly registry: PaymentGatewayRegistry,
    private readonly courseRepository: CourseRepository,
    private readonly enrollmentService: EnrollmentService,
    private readonly cacheService: CacheService,
    @Optional() private readonly notificationService?: NotificationService,
    @Optional() private readonly userRepository?: UserRepository,
  ) {}

  private webhookCacheKey(
    tenantId: string,
    provider: string,
    eventId: string,
  ): string {
    return `payment:webhook:${tenantId}:${provider}:${eventId}`;
  }

  private async evaluateDiscount(
    tenantId: string,
    courseId: string,
    subtotal: number,
    currency: string,
    couponCode?: string,
  ): Promise<{ discount: number; normalizedCode?: string }> {
    if (!couponCode) return { discount: 0 };

    const code = couponCode.trim().toUpperCase();
    const coupon = await this.paymentRepository.findCouponByCode(tenantId, code);
    if (!coupon || !coupon.active) {
      throw new BadRequestException('Invalid or inactive coupon code');
    }

    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < Date.now()) {
      throw new BadRequestException('This coupon has expired');
    }

    if (coupon.max_uses && coupon.used_count >= coupon.max_uses) {
      throw new BadRequestException('This coupon has reached its usage limit');
    }

    if (
      coupon.applicable_course_ids?.length > 0 &&
      !coupon.applicable_course_ids.some((id) => String(id) === courseId)
    ) {
      throw new BadRequestException(
        'This coupon does not apply to the selected course',
      );
    }

    if (coupon.discount_type === CouponDiscountType.PERCENT) {
      const pct = Math.min(100, Math.max(0, coupon.discount_value));
      return {
        discount: roundCurrencyAmount((subtotal * pct) / 100),
        normalizedCode: code,
      };
    }

    if (coupon.currency && coupon.currency.toUpperCase() !== currency) {
      throw new BadRequestException(
        `Coupon "${code}" applies only to ${coupon.currency} purchases`,
      );
    }

    return {
      discount: roundCurrencyAmount(Math.min(subtotal, coupon.discount_value)),
      normalizedCode: code,
    };
  }

  private async finalizePaidOrder(
    tenantId: string,
    order: OrderDocument,
    providerPaymentId?: string,
    idempotencyKey?: string,
  ): Promise<OrderDocument> {
    const transitioned = await this.paymentRepository.markOrderPaidAtomically(
      tenantId,
      String(order._id),
      {
        providerPaymentId,
        idempotencyKey,
      },
    );

    if (transitioned) {
      if (transitioned.coupon_code) {
        await this.paymentRepository.incrementCouponUsage(
          tenantId,
          transitioned.coupon_code,
        );
      }

      await this.enrollmentService.enrollUserByAdmin(
        tenantId,
        String(transitioned.course_id),
        String(transitioned.user_id),
        String(transitioned._id),
      );

      if (this.notificationService && this.userRepository) {
        Promise.all([
          this.userRepository.findById(String(transitioned.user_id)),
          this.courseRepository.findByIdLean(
            tenantId,
            String(transitioned.course_id),
          ),
        ])
          .then(([user, course]) => {
            if (user?.email && course) {
              const name =
                [user.first_name, user.last_name].filter(Boolean).join(' ') ||
                user.email;
              const amountLabel =
                transitioned.amount > 0
                  ? `${transitioned.currency} ${transitioned.amount.toFixed(2)}`
                  : 'Free / Coupon';
              return this.notificationService!.sendEnrollmentReceiptEmail(
                tenantId,
                user.email,
                name,
                course.title,
                course.slug,
                amountLabel,
              );
            }
            return undefined;
          })
          .catch(() => undefined);
      }

      return transitioned;
    }

    // Order was already paid previously; ensure enrollment idempotently
    await this.enrollmentService.enrollUserByAdmin(
      tenantId,
      String(order.course_id),
      String(order.user_id),
      String(order._id),
    );
    return order;
  }

  async createCheckout(
    tenantId: string,
    userId: string,
    customerEmail: string | undefined,
    input: CreateCheckoutInput,
    origins: { siteOrigin: string; apiOrigin: string },
  ) {
    const course = await this.courseRepository.findByIdLean(
      tenantId,
      input.courseId,
    );
    if (!course || course.status !== CoursePublishStatus.PUBLISHED) {
      throw new NotFoundException('Published course not found');
    }

    if (course.access_type === CourseAccessType.FREE) {
      throw new BadRequestException(
        'Free courses can be enrolled directly without checkout',
      );
    }

    if (course.access_type === CourseAccessType.INVITE_ONLY) {
      throw new ForbiddenException(
        'This course requires an administrator invitation',
      );
    }

    const checkoutOptions =
      await this.paymentConfigService.getPublicCheckoutOptions(
        tenantId,
        input.currency || course.currency,
      );

    const currency = (
      input.currency ||
      course.currency ||
      checkoutOptions.defaultCurrency
    ).toUpperCase();

    const basePrice =
      course.currency_prices?.[currency] !== undefined
        ? Number(course.currency_prices[currency])
        : Number(course.price || 0);

    const subtotal = roundCurrencyAmount(basePrice);
    const { discount, normalizedCode } = await this.evaluateDiscount(
      tenantId,
      String(course._id),
      subtotal,
      currency,
      input.couponCode,
    );

    const taxableAmount = Math.max(0, roundCurrencyAmount(subtotal - discount));
    const taxRate = checkoutOptions.checkoutSettings.taxRatePercent || 0;
    const taxAmount = roundCurrencyAmount((taxableAmount * taxRate) / 100);
    const totalAmount = roundCurrencyAmount(taxableAmount + taxAmount);
    const amountMinor = toMinorUnits(totalAmount, currency);

    const invoicePrefix =
      checkoutOptions.checkoutSettings.invoicePrefix || 'INV';
    const invoiceNumber = `${invoicePrefix}-${Date.now().toString(36).toUpperCase()}`;

    if (totalAmount <= 0) {
      const order = await this.paymentRepository.createOrder({
        tenant_id: new Types.ObjectId(tenantId),
        user_id: new Types.ObjectId(userId),
        course_id: new Types.ObjectId(String(course._id)),
        provider: 'coupon',
        subtotal_amount: subtotal,
        discount_amount: discount,
        tax_amount: taxAmount,
        amount: 0,
        amount_minor: 0,
        currency,
        status: OrderState.CREATED,
        coupon_code: normalizedCode,
        invoice_number: invoiceNumber,
        billing_details: input.billingDetails ?? {},
      });

      const paidOrder = await this.finalizePaidOrder(tenantId, order);
      return {
        orderId: String(paidOrder._id),
        status: OrderState.PAID,
        provider: 'coupon',
        currency,
        breakdown: { subtotal, discount, tax: taxAmount, total: 0 },
        action: { type: 'free_coupon_enrolled' as const },
      };
    }

    const selectedProvider =
      input.provider || checkoutOptions.recommendedProvider;
    if (!selectedProvider) {
      throw new BadRequestException(
        'No enabled payment gateway is available for this academy yet',
      );
    }

    const adapter = this.registry.getAdapter(selectedProvider);
    const { entry, context } =
      await this.paymentConfigService.resolveGatewayContext(
        tenantId,
        adapter.providerId,
      );

    const order = await this.paymentRepository.createOrder({
      tenant_id: new Types.ObjectId(tenantId),
      user_id: new Types.ObjectId(userId),
      course_id: new Types.ObjectId(String(course._id)),
      provider: adapter.providerId,
      environment: entry.mode,
      subtotal_amount: subtotal,
      discount_amount: discount,
      tax_amount: taxAmount,
      amount: totalAmount,
      amount_minor: amountMinor,
      currency,
      status: OrderState.CREATED,
      coupon_code: normalizedCode,
      invoice_number: invoiceNumber,
      billing_details: input.billingDetails ?? {},
    });

    const defaultReturn = `${origins.siteOrigin}/courses/${course.slug}`;
    const checkoutResult = await adapter.createCheckout({
      orderId: String(order._id),
      courseId: String(course._id),
      courseTitle: course.title,
      amount: totalAmount,
      amountMinor,
      currency,
      invoiceNumber,
      customerEmail,
      returnUrl: input.returnUrl || defaultReturn,
      cancelUrl: input.cancelUrl || defaultReturn,
      callbackUrl: `${origins.apiOrigin}/api/v1/webhooks/payments/${tenantId}/${adapter.providerId}`,
      context,
    });

    order.provider_order_id = checkoutResult.providerOrderId;
    if (checkoutResult.initialStatus) {
      order.status = checkoutResult.initialStatus;
    }
    await this.paymentRepository.saveOrder(order);

    return {
      orderId: String(order._id),
      status: order.status,
      provider: adapter.providerId,
      mode: context.mode,
      currency,
      invoiceNumber,
      breakdown: { subtotal, discount, tax: taxAmount, total: totalAmount },
      action: checkoutResult.action,
    };
  }

  async verifyCheckout(
    tenantId: string,
    userId: string,
    input: VerifyPaymentInput,
  ) {
    const order = await this.paymentRepository.findOrderByIdInTenant(
      tenantId,
      input.orderId,
    );
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (String(order.user_id) !== userId) {
      throw new ForbiddenException('You do not have access to this order');
    }

    if (order.status === OrderState.PAID) {
      await this.enrollmentService.enrollUserByAdmin(
        tenantId,
        String(order.course_id),
        String(order.user_id),
        String(order._id),
      );
      return {
        verified: true,
        status: OrderState.PAID,
        orderId: String(order._id),
      };
    }

    const providerId = input.provider || order.provider;
    const adapter = this.registry.getAdapter(providerId);
    const { context } = await this.paymentConfigService.resolveGatewayContext(
      tenantId,
      adapter.providerId,
      {
        modeOverride: order.environment,
        allowDisabled: true,
      },
    );

    const verification = await adapter.verifyPayment({
      orderId: String(order._id),
      providerOrderId: order.provider_order_id,
      expectedAmount: order.amount,
      expectedAmountMinor: order.amount_minor,
      expectedCurrency: order.currency,
      payload: input.payload ?? {},
      context,
    });

    if (!verification.verified || verification.status !== OrderState.PAID) {
      if (verification.status === OrderState.FAILED) {
        order.status = OrderState.FAILED;
        order.failure_reason = verification.failureReason;
        await this.paymentRepository.saveOrder(order);
      }
      return {
        verified: false,
        status: order.status,
        orderId: String(order._id),
        failureReason: verification.failureReason,
      };
    }

    if (
      verification.verifiedAmountMinor !== undefined &&
      verification.verifiedAmountMinor < order.amount_minor
    ) {
      throw new BadRequestException('Verified payment amount is less than order total');
    }

    if (
      verification.verifiedCurrency &&
      verification.verifiedCurrency.toUpperCase() !== order.currency.toUpperCase()
    ) {
      throw new BadRequestException('Verified currency does not match order currency');
    }

    const paid = await this.finalizePaidOrder(
      tenantId,
      order,
      verification.providerPaymentId,
    );

    return {
      verified: true,
      status: paid.status,
      orderId: String(paid._id),
    };
  }

  async handleWebhook(
    tenantId: string,
    provider: string,
    rawBody: Buffer,
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
  ) {
    const adapter = this.registry.getAdapter(provider);
    const { context } = await this.paymentConfigService.resolveGatewayContext(
      tenantId,
      adapter.providerId,
      { allowDisabled: true },
    );

    const event = await adapter.verifyWebhook({
      rawBody,
      payload,
      headers,
      context,
    });

    if (!event.verified) {
      throw new UnauthorizedException(
        event.failureReason || 'Invalid payment webhook signature',
      );
    }

    if (event.eventId) {
      const cacheKey = this.webhookCacheKey(
        tenantId,
        adapter.providerId,
        event.eventId,
      );
      const cached = await this.cacheService.get<boolean>(cacheKey);
      if (cached) {
        return { received: true, deduplicated: true };
      }

      const existingOrder =
        await this.paymentRepository.findOrderByIdempotencyEvent(
          tenantId,
          adapter.providerId,
          event.eventId,
        );
      if (existingOrder) {
        await this.cacheService.set(
          cacheKey,
          true,
          WEBHOOK_IDEMPOTENCY_TTL_SECONDS,
        );
        return { received: true, deduplicated: true };
      }
    }

    let order: OrderDocument | null = null;
    if (event.orderId) {
      order = await this.paymentRepository.findOrderByIdInTenant(
        tenantId,
        event.orderId,
      );
    }
    if (!order && event.providerOrderId) {
      order = await this.paymentRepository.findOrderByProviderOrderId(
        tenantId,
        adapter.providerId,
        event.providerOrderId,
      );
    }

    if (!order) {
      return { received: true, ignored: 'order_not_found' };
    }

    if (event.status === OrderState.PAID) {
      if (
        event.amountMinor !== undefined &&
        event.amountMinor < order.amount_minor
      ) {
        throw new BadRequestException(
          'Webhook amount does not match expected order amount',
        );
      }

      if (
        event.currency &&
        event.currency.toUpperCase() !== order.currency.toUpperCase()
      ) {
        throw new BadRequestException(
          'Webhook currency does not match expected order currency',
        );
      }

      await this.finalizePaidOrder(
        tenantId,
        order,
        event.providerPaymentId,
        event.eventId || undefined,
      );
    } else if (
      event.status === OrderState.FAILED &&
      order.status !== OrderState.PAID
    ) {
      order.status = OrderState.FAILED;
      order.failure_reason = event.failureReason;
      await this.paymentRepository.saveOrder(order);
    }

    if (event.eventId) {
      await this.cacheService.set(
        this.webhookCacheKey(tenantId, adapter.providerId, event.eventId),
        true,
        WEBHOOK_IDEMPOTENCY_TTL_SECONDS,
      );
    }

    return { received: true, orderId: String(order._id), status: event.status };
  }

  async resolveManualOrder(
    tenantId: string,
    orderId: string,
    input: ManualOrderResolutionInput,
  ) {
    const order = await this.paymentRepository.findOrderByIdInTenant(
      tenantId,
      orderId,
    );
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.status === OrderState.PAID) {
      return order;
    }

    if (input.status === 'paid') {
      return this.finalizePaidOrder(tenantId, order, `manual_${orderId}`);
    }

    order.status = OrderState.FAILED;
    order.failure_reason = input.note || 'Rejected by academy administrator';
    return this.paymentRepository.saveOrder(order);
  }

  async listTenantOrders(tenantId: string) {
    return this.paymentRepository.listOrdersByTenant(tenantId);
  }

  async listMyOrders(tenantId: string, userId: string) {
    return this.paymentRepository.listOrdersByUser(tenantId, userId);
  }

  async listCoupons(tenantId: string) {
    return this.paymentRepository.listCouponsByTenant(tenantId);
  }

  async createCoupon(tenantId: string, input: CreateCouponInput) {
    const existing = await this.paymentRepository.findCouponByCode(
      tenantId,
      input.code,
    );
    if (existing) {
      throw new ConflictException(`Coupon code "${input.code}" already exists`);
    }

    if (
      input.discountType === CouponDiscountType.PERCENT &&
      input.discountValue > 100
    ) {
      throw new BadRequestException('Percentage discount cannot exceed 100');
    }

    return this.paymentRepository.createCoupon({
      tenant_id: new Types.ObjectId(tenantId),
      code: input.code.toUpperCase(),
      discount_type: input.discountType,
      discount_value: input.discountValue,
      currency: input.currency?.toUpperCase(),
      max_uses: input.maxUses,
      expires_at: input.expiresAt ? new Date(input.expiresAt) : undefined,
      applicable_course_ids: input.applicableCourseIds.map(
        (id) => new Types.ObjectId(id),
      ),
      active: input.active,
    });
  }

  async deleteCoupon(tenantId: string, couponId: string) {
    const deleted = await this.paymentRepository.deleteCouponInTenant(
      tenantId,
      couponId,
    );
    if (!deleted) {
      throw new NotFoundException('Coupon not found');
    }
    return { deleted: true, couponId };
  }
}
