import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import {
  CreateWebhookEndpointInput,
  UpdateWebhookEndpointInput,
  WebhookDeliveryStatus,
  WebhookEndpointView,
  WebhookEventType,
} from '@openlms/types';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { assertSafeGatewayUrl } from 'src/modules/payment/security/ssrf-guard';
import { IntegrationRepository } from '../repository/integration.repository';

export function buildHmacSignatureHeader(
  secret: string,
  timestampSeconds: number,
  rawBody: string,
): string {
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest('hex');
  return `t=${timestampSeconds},v1=${digest}`;
}

@Injectable()
export class WebhookDispatcherService {
  private readonly logger = new Logger(WebhookDispatcherService.name);

  constructor(
    private readonly integrationRepository: IntegrationRepository,
    private readonly cryptoService: CredentialEncryptionService,
  ) {}

  private toView(doc: Record<string, any>): WebhookEndpointView {
    return {
      id: String(doc._id),
      name: doc.name,
      url: doc.url,
      events: doc.events || [],
      enabled: Boolean(doc.enabled),
      description: doc.description,
      maskedSecret: doc.masked_secret || '••••',
      createdAt: doc.createdAt
        ? new Date(doc.createdAt).toISOString()
        : undefined,
    };
  }

  async listEndpoints(tenantId: string): Promise<WebhookEndpointView[]> {
    const docs = await this.integrationRepository.listWebhookEndpoints(tenantId);
    return docs.map((d) => this.toView(d as any));
  }

  async createEndpoint(
    tenantId: string,
    input: CreateWebhookEndpointInput,
  ): Promise<{ endpoint: WebhookEndpointView; signingSecret: string }> {
    assertSafeGatewayUrl(input.url);
    const rawSecret =
      input.secret?.trim() ||
      `whsec_${crypto.randomBytes(20).toString('hex')}`;

    const created = await this.integrationRepository.createWebhookEndpoint({
      tenant_id: new Types.ObjectId(tenantId),
      name: input.name,
      url: input.url,
      events: input.events,
      encrypted_secret: this.cryptoService.encryptString(rawSecret),
      masked_secret: this.cryptoService.maskSecretValue(rawSecret),
      enabled: input.enabled,
      description: input.description,
    });

    return {
      endpoint: this.toView(created as any),
      signingSecret: rawSecret,
    };
  }

  async updateEndpoint(
    tenantId: string,
    endpointId: string,
    input: UpdateWebhookEndpointInput,
  ): Promise<WebhookEndpointView> {
    if (input.url) {
      assertSafeGatewayUrl(input.url);
    }

    const fields: Record<string, any> = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.events !== undefined ? { events: input.events } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
    };

    if (input.secret && !this.cryptoService.isMaskedValue(input.secret)) {
      fields.encrypted_secret = this.cryptoService.encryptString(input.secret);
      fields.masked_secret = this.cryptoService.maskSecretValue(input.secret);
    }

    const updated = await this.integrationRepository.updateWebhookEndpoint(
      tenantId,
      endpointId,
      fields,
    );

    if (!updated) {
      throw new NotFoundException('Webhook endpoint not found');
    }

    return this.toView(updated as any);
  }

  async deleteEndpoint(tenantId: string, endpointId: string) {
    const deleted = await this.integrationRepository.deleteWebhookEndpoint(
      tenantId,
      endpointId,
    );
    if (!deleted) {
      throw new NotFoundException('Webhook endpoint not found');
    }
    return { deleted: true };
  }

  async listDeliveries(tenantId: string, limit = 30) {
    const docs = await this.integrationRepository.listRecentDeliveries(
      tenantId,
      limit,
    );
    return docs.map((d: Record<string, any>) => ({
      id: String(d._id),
      endpointId: String(d.endpoint_id),
      endpointName: d.endpoint_name,
      targetUrl: d.target_url,
      event: d.event,
      deliveryId: d.delivery_id,
      status: d.status,
      httpStatus: d.http_status,
      latencyMs: d.latency_ms,
      payloadPreview: d.payload_preview,
      responseSnippet: d.response_snippet,
      errorMessage: d.error_message,
      createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : undefined,
    }));
  }

  async pingEndpoint(tenantId: string, endpointId: string) {
    const endpoint = await this.integrationRepository.findWebhookEndpointById(
      tenantId,
      endpointId,
    );
    if (!endpoint) {
      throw new NotFoundException('Webhook endpoint not found');
    }

    return this.deliverToEndpoint(
      tenantId,
      endpoint as Record<string, any>,
      WebhookEventType.WEBHOOK_TEST,
      {
        message: 'OpenLMS test webhook ping',
        endpointId,
      },
    );
  }

  async dispatchEvent(
    tenantId: string,
    event: WebhookEventType,
    data: Record<string, unknown>,
  ): Promise<void> {
    try {
      const endpoints =
        await this.integrationRepository.findActiveEndpointsForEvent(
          tenantId,
          event,
        );
      if (endpoints.length === 0) return;

      await Promise.allSettled(
        endpoints.map((ep) =>
          this.deliverToEndpoint(
            tenantId,
            ep as Record<string, any>,
            event,
            data,
          ),
        ),
      );
    } catch (error) {
      this.logger.warn(
        `Non-blocking webhook dispatch skipped for ${event} (${tenantId}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async deliverToEndpoint(
    tenantId: string,
    endpoint: Record<string, any>,
    event: WebhookEventType,
    data: Record<string, unknown>,
  ) {
    const deliveryId = `dlv_${crypto.randomUUID().replace(/-/g, '')}`;
    const timestampSeconds = Math.floor(Date.now() / 1000);
    const bodyString = JSON.stringify({
      id: deliveryId,
      event,
      tenantId,
      timestamp: new Date(timestampSeconds * 1000).toISOString(),
      data,
    });

    const secret = this.cryptoService.decryptString(endpoint.encrypted_secret);
    const signatureHeader = buildHmacSignatureHeader(
      secret,
      timestampSeconds,
      bodyString,
    );
    const startedAt = Date.now();

    let status = WebhookDeliveryStatus.FAILED;
    let httpStatus: number | undefined;
    let responseSnippet: string | undefined;
    let errorMessage: string | undefined;

    try {
      assertSafeGatewayUrl(endpoint.url);

      const response = await fetch(endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-OpenLMS-Event': event,
          'X-OpenLMS-Delivery-Id': deliveryId,
          'X-OpenLMS-Signature': signatureHeader,
          'User-Agent': 'OpenLMS-Webhook-Dispatcher/1.0',
        },
        body: bodyString,
        signal: AbortSignal.timeout(6000),
      });

      httpStatus = response.status;
      responseSnippet = (await response.text().catch(() => '')).slice(0, 240);
      status = response.ok
        ? WebhookDeliveryStatus.SUCCESS
        : WebhookDeliveryStatus.FAILED;
      if (!response.ok) {
        errorMessage = `HTTP ${response.status}`;
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Request failed';
    }

    const delivery = await this.integrationRepository.createDeliveryLog({
      tenant_id: new Types.ObjectId(tenantId),
      endpoint_id: new Types.ObjectId(String(endpoint._id)),
      endpoint_name: endpoint.name,
      target_url: endpoint.url,
      event,
      delivery_id: deliveryId,
      status,
      http_status: httpStatus,
      latency_ms: Date.now() - startedAt,
      payload_preview: bodyString.slice(0, 320),
      response_snippet: responseSnippet,
      error_message: errorMessage,
    });

    return {
      deliveryId,
      status,
      httpStatus,
      latencyMs: delivery.latency_ms,
      errorMessage,
    };
  }
}
