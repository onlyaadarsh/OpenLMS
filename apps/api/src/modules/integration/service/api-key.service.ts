import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { ApiKeyScope, CreateApiKeyInput } from '@openlms/types';
import { IntegrationRepository } from '../repository/integration.repository';

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

@Injectable()
export class ApiKeyService {
  constructor(
    private readonly integrationRepository: IntegrationRepository,
  ) {}

  async listKeys(tenantId: string) {
    const docs = await this.integrationRepository.listApiKeys(tenantId);
    return docs.map((doc: Record<string, any>) => ({
      id: String(doc._id),
      name: doc.name,
      keyPrefix: doc.key_prefix,
      scopes: doc.scopes || [],
      revoked: Boolean(doc.revoked),
      expiresAt: doc.expires_at
        ? new Date(doc.expires_at).toISOString()
        : undefined,
      lastUsedAt: doc.last_used_at
        ? new Date(doc.last_used_at).toISOString()
        : undefined,
      createdAt: doc.createdAt
        ? new Date(doc.createdAt).toISOString()
        : undefined,
    }));
  }

  async createKey(
    tenantId: string,
    actorUserId: string,
    input: CreateApiKeyInput,
  ) {
    const rawSecret = `olms_live_${crypto.randomBytes(24).toString('hex')}`;
    const prefix = rawSecret.slice(0, 18);
    const expiresAt = input.expiresInDays
      ? new Date(Date.now() + input.expiresInDays * 86_400_000)
      : undefined;

    const created = await this.integrationRepository.createApiKey({
      tenant_id: new Types.ObjectId(tenantId),
      name: input.name,
      key_prefix: prefix,
      key_hash: hashApiKey(rawSecret),
      scopes: input.scopes,
      revoked: false,
      expires_at: expiresAt,
      created_by: Types.ObjectId.isValid(actorUserId)
        ? new Types.ObjectId(actorUserId)
        : undefined,
    });

    return {
      key: {
        id: String(created._id),
        name: created.name,
        keyPrefix: created.key_prefix,
        scopes: created.scopes,
        revoked: created.revoked,
        expiresAt: created.expires_at?.toISOString(),
        createdAt: new Date().toISOString(),
      },
      plainTextKey: rawSecret,
    };
  }

  async revokeKey(tenantId: string, keyId: string) {
    const revoked = await this.integrationRepository.revokeApiKey(
      tenantId,
      keyId,
    );
    if (!revoked) {
      throw new NotFoundException('API key not found');
    }
    return { revoked: true };
  }

  async verifyKey(
    rawKey: string,
    requiredScopes: ApiKeyScope[] = [],
  ): Promise<{ tenantId: string; scopes: ApiKeyScope[]; keyId: string }> {
    const trimmed = String(rawKey || '').trim();
    if (!trimmed) {
      throw new UnauthorizedException('API key is required');
    }

    const record = await this.integrationRepository.findApiKeyByHash(
      hashApiKey(trimmed),
    );
    if (!record || record.revoked) {
      throw new UnauthorizedException('Invalid or revoked API key');
    }

    if (record.expires_at && new Date(record.expires_at).getTime() < Date.now()) {
      throw new UnauthorizedException('API key has expired');
    }

    const scopes = (record.scopes || []) as ApiKeyScope[];
    for (const required of requiredScopes) {
      if (!scopes.includes(required)) {
        throw new ForbiddenException(
          `API key lacks required scope: ${required}`,
        );
      }
    }

    this.integrationRepository
      .touchApiKeyLastUsed(record._id as Types.ObjectId)
      .catch(() => {});

    return {
      tenantId: String(record.tenant_id),
      scopes,
      keyId: String(record._id),
    };
  }
}
