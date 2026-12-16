import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { OrderState } from '@openlms/types';
import { Coupon, CouponDocument } from '../schemas/coupon.schema';
import { Order, OrderDocument } from '../schemas/order.schema';
import {
  PaymentGatewayConfig,
  PaymentGatewayConfigDocument,
} from '../schemas/payment-gateway-config.schema';

@Injectable()
export class PaymentRepository implements OnModuleInit {
  private readonly logger = new Logger(PaymentRepository.name);

  constructor(
    @InjectModel(PaymentGatewayConfig.name)
    private readonly configModel: Model<PaymentGatewayConfigDocument>,
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Coupon.name)
    private readonly couponModel: Model<CouponDocument>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureIdempotencyPartialIndex();
  }

  async ensureIdempotencyPartialIndex(): Promise<void> {
    try {
      const indexes = await this.orderModel?.collection?.indexes?.();
      if (!Array.isArray(indexes)) return;

      const legacyIndex = indexes.find(
        (idx) =>
          idx.name === 'tenant_id_1_provider_1_idempotency_key_1' &&
          !idx.partialFilterExpression,
      );
      if (!legacyIndex) return;

      await this.orderModel.collection.dropIndex(
        'tenant_id_1_provider_1_idempotency_key_1',
      );
      await this.orderModel.syncIndexes();
      this.logger.log(
        'Migrated orders idempotency index from legacy sparse index to partialFilterExpression',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/NamespaceNotFound|ns does not exist/i.test(message)) {
        this.logger.warn(`Skipped automatic orders index sync: ${message}`);
      }
    }
  }

  async findConfigByTenant(tenantId: string) {
    return this.configModel
      .findOne({ tenant_id: new Types.ObjectId(tenantId) })
      .lean();
  }

  async upsertConfig(tenantId: string, update: Partial<PaymentGatewayConfig>) {
    return this.configModel
      .findOneAndUpdate(
        { tenant_id: new Types.ObjectId(tenantId) },
        {
          $set: {
            ...update,
            tenant_id: new Types.ObjectId(tenantId),
          },
        },
        { new: true, upsert: true },
      )
      .lean();
  }

  async createOrder(data: Partial<Order>): Promise<OrderDocument> {
    const doc = new this.orderModel(data);
    return doc.save();
  }

  async saveOrder(doc: OrderDocument): Promise<OrderDocument> {
    return doc.save();
  }

  async findOrderByIdInTenant(
    tenantId: string,
    orderId: string,
  ): Promise<OrderDocument | null> {
    if (!Types.ObjectId.isValid(orderId)) return null;
    return this.orderModel.findOne({
      _id: new Types.ObjectId(orderId),
      tenant_id: new Types.ObjectId(tenantId),
    });
  }

  async findOrderByProviderOrderId(
    tenantId: string,
    provider: string,
    providerOrderId: string,
  ): Promise<OrderDocument | null> {
    return this.orderModel.findOne({
      tenant_id: new Types.ObjectId(tenantId),
      provider,
      provider_order_id: providerOrderId,
    });
  }

  async findOrderByIdempotencyEvent(
    tenantId: string,
    provider: string,
    idempotencyKey: string,
  ) {
    return this.orderModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        provider,
        idempotency_key: idempotencyKey,
      })
      .lean();
  }

  async markOrderPaidAtomically(
    tenantId: string,
    orderId: string,
    patch: {
      providerPaymentId?: string;
      idempotencyKey?: string;
    },
  ): Promise<OrderDocument | null> {
    const setFields: Record<string, unknown> = {
      status: OrderState.PAID,
      paid_at: new Date(),
    };
    if (patch.providerPaymentId) {
      setFields.provider_payment_id = patch.providerPaymentId;
    }
    if (patch.idempotencyKey) {
      setFields.idempotency_key = patch.idempotencyKey;
    }

    return this.orderModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(orderId),
        tenant_id: new Types.ObjectId(tenantId),
        status: { $ne: OrderState.PAID },
      },
      { $set: setFields },
      { new: true },
    );
  }

  async listOrdersByTenant(tenantId: string, limit = 50) {
    return this.orderModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('course_id', 'title slug')
      .populate('user_id', 'firstName lastName email')
      .lean();
  }

  async listOrdersByUser(tenantId: string, userId: string) {
    return this.orderModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        user_id: new Types.ObjectId(userId),
      })
      .sort({ createdAt: -1 })
      .populate('course_id', 'title slug thumbnail_url')
      .lean();
  }

  async findCouponByCode(tenantId: string, code: string) {
    return this.couponModel
      .findOne({
        tenant_id: new Types.ObjectId(tenantId),
        code: code.trim().toUpperCase(),
      })
      .lean();
  }

  async listCouponsByTenant(tenantId: string) {
    return this.couponModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .lean();
  }

  async createCoupon(data: Partial<Coupon>): Promise<CouponDocument> {
    const doc = new this.couponModel(data);
    return doc.save();
  }

  async deleteCouponInTenant(tenantId: string, couponId: string) {
    if (!Types.ObjectId.isValid(couponId)) return null;
    return this.couponModel.findOneAndDelete({
      _id: new Types.ObjectId(couponId),
      tenant_id: new Types.ObjectId(tenantId),
    });
  }

  async incrementCouponUsage(tenantId: string, code: string) {
    return this.couponModel.findOneAndUpdate(
      {
        tenant_id: new Types.ObjectId(tenantId),
        code: code.trim().toUpperCase(),
      },
      { $inc: { used_count: 1 } },
      { new: true },
    );
  }
}
