import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { WebhookEventType } from '@openlms/types';
import {
  HeadlessApiKey,
  HeadlessApiKeyDocument,
} from '../schemas/api-key.schema';
import {
  WebhookDelivery,
  WebhookDeliveryDocument,
} from '../schemas/webhook-delivery.schema';
import {
  WebhookEndpoint,
  WebhookEndpointDocument,
} from '../schemas/webhook-endpoint.schema';
import {
  XapiStatement,
  XapiStatementDocument,
} from '../schemas/xapi-statement.schema';

@Injectable()
export class IntegrationRepository {
  constructor(
    @InjectModel(WebhookEndpoint.name)
    private readonly webhookModel: Model<WebhookEndpointDocument>,
    @InjectModel(WebhookDelivery.name)
    private readonly deliveryModel: Model<WebhookDeliveryDocument>,
    @InjectModel(HeadlessApiKey.name)
    private readonly apiKeyModel: Model<HeadlessApiKeyDocument>,
    @InjectModel(XapiStatement.name)
    private readonly xapiModel: Model<XapiStatementDocument>,
  ) {}

  async createWebhookEndpoint(data: Partial<WebhookEndpoint>) {
    return this.webhookModel.create(data);
  }

  async listWebhookEndpoints(tenantId: string) {
    return this.webhookModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .lean();
  }

  async findWebhookEndpointById(tenantId: string, endpointId: string) {
    if (!Types.ObjectId.isValid(endpointId)) return null;
    return this.webhookModel
      .findOne({
        _id: new Types.ObjectId(endpointId),
        tenant_id: new Types.ObjectId(tenantId),
      })
      .lean();
  }

  async updateWebhookEndpoint(
    tenantId: string,
    endpointId: string,
    fields: Record<string, any>,
  ) {
    if (!Types.ObjectId.isValid(endpointId)) return null;
    return this.webhookModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(endpointId),
          tenant_id: new Types.ObjectId(tenantId),
        },
        { $set: fields },
        { new: true },
      )
      .lean();
  }

  async deleteWebhookEndpoint(
    tenantId: string,
    endpointId: string,
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(endpointId)) return false;
    const deleted = await this.webhookModel.findOneAndDelete({
      _id: new Types.ObjectId(endpointId),
      tenant_id: new Types.ObjectId(tenantId),
    });
    return Boolean(deleted);
  }

  async findActiveEndpointsForEvent(
    tenantId: string,
    event: WebhookEventType,
  ) {
    return this.webhookModel
      .find({
        tenant_id: new Types.ObjectId(tenantId),
        enabled: true,
        events: event,
      })
      .lean();
  }

  async createDeliveryLog(data: Partial<WebhookDelivery>) {
    return this.deliveryModel.create(data);
  }

  async listRecentDeliveries(tenantId: string, limit = 30) {
    return this.deliveryModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async createApiKey(data: Partial<HeadlessApiKey>) {
    return this.apiKeyModel.create(data);
  }

  async listApiKeys(tenantId: string) {
    return this.apiKeyModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .lean();
  }

  async revokeApiKey(tenantId: string, keyId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(keyId)) return false;
    const updated = await this.apiKeyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(keyId),
        tenant_id: new Types.ObjectId(tenantId),
      },
      { $set: { revoked: true } },
      { new: true },
    );
    return Boolean(updated);
  }

  async findApiKeyByHash(keyHash: string) {
    return this.apiKeyModel
      .findOne({ key_hash: keyHash, revoked: false })
      .setOptions({ bypassTenantCheck: true })
      .lean();
  }

  async touchApiKeyLastUsed(keyId: string | Types.ObjectId): Promise<void> {
    await this.apiKeyModel
      .updateOne(
        { _id: new Types.ObjectId(String(keyId)) },
        { $set: { last_used_at: new Date() } },
      )
      .setOptions({ bypassTenantCheck: true });
  }

  async createXapiStatement(data: Partial<XapiStatement>) {
    return this.xapiModel.create(data);
  }

  async listRecentXapiStatements(tenantId: string, limit = 30) {
    return this.xapiModel
      .find({ tenant_id: new Types.ObjectId(tenantId) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }
}
