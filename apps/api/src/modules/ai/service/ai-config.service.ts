import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiProviderDescriptor,
  AiProviderId,
  UpdateAiConfigInput,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { assertSafeGatewayUrl } from 'src/modules/payment/security/ssrf-guard';
import { AiProviderRegistry } from '../adapters/ai-provider.registry';
import { AiRepository } from '../repository/ai.repository';
import { StoredAiProviderEntry } from '../schemas/ai-config.schema';

const AI_CONFIG_TTL_SECONDS = 300;

export interface SanitizedAiProviderEntry {
  provider: AiProviderId;
  displayLabel: string;
  model: string;
  embeddingModel?: string;
  baseUrl?: string;
  enabled: boolean;
  hasApiKey: boolean;
  maskedApiKey?: string;
  usingPlatformFallback: boolean;
}

export interface AdminAiConfigView {
  tenantId: string;
  enabled: boolean;
  activeProvider: AiProviderId;
  monthlyTokenLimit: number;
  rateLimitPerMinute: number;
  providers: SanitizedAiProviderEntry[];
  descriptors: AiProviderDescriptor[];
}

@Injectable()
export class AiConfigService {
  constructor(
    private readonly aiRepository: AiRepository,
    private readonly registry: AiProviderRegistry,
    private readonly cryptoService: CredentialEncryptionService,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
  ) {}

  private cacheKey(tenantId: string): string {
    return `ai:config:${tenantId}`;
  }

  getPlatformFallbackKey(provider: AiProviderId): string | undefined {
    switch (provider) {
      case AiProviderId.GEMINI:
        return (
          this.configService.get<string>('GEMINI_API_KEY') ||
          process.env.GEMINI_API_KEY
        );
      case AiProviderId.OPENAI:
        return (
          this.configService.get<string>('OPENAI_API_KEY') ||
          process.env.OPENAI_API_KEY
        );
      case AiProviderId.ANTHROPIC:
        return (
          this.configService.get<string>('ANTHROPIC_API_KEY') ||
          process.env.ANTHROPIC_API_KEY
        );
      case AiProviderId.XAI:
        return (
          this.configService.get<string>('XAI_API_KEY') ||
          process.env.XAI_API_KEY
        );
      case AiProviderId.OPENAI_COMPATIBLE:
        return (
          this.configService.get<string>('OPENAI_COMPATIBLE_API_KEY') ||
          process.env.OPENAI_COMPATIBLE_API_KEY
        );
      default:
        return undefined;
    }
  }

  async getStoredConfigCached(tenantId: string) {
    return this.cacheService.getOrSet(
      this.cacheKey(tenantId),
      AI_CONFIG_TTL_SECONDS,
      () => this.aiRepository.findConfigByTenant(tenantId),
    );
  }

  async getAdminConfig(tenantId: string): Promise<AdminAiConfigView> {
    const doc = await this.getStoredConfigCached(tenantId);
    const descriptors = this.registry.listDescriptors();

    if (!doc) {
      return {
        tenantId,
        enabled: false,
        activeProvider: AiProviderId.GEMINI,
        monthlyTokenLimit: 500_000,
        rateLimitPerMinute: 30,
        providers: [],
        descriptors,
      };
    }

    const providers: SanitizedAiProviderEntry[] = (doc.providers || []).map(
      (entry) => {
        const plainKey = entry.encrypted_api_key
          ? this.cryptoService.decryptString(entry.encrypted_api_key)
          : '';
        const hasPlatformKey = Boolean(
          this.getPlatformFallbackKey(entry.provider),
        );

        return {
          provider: entry.provider,
          displayLabel: entry.display_label,
          model: entry.model,
          embeddingModel: entry.embedding_model,
          baseUrl: entry.base_url,
          enabled: entry.enabled,
          hasApiKey: Boolean(plainKey),
          maskedApiKey: plainKey
            ? this.cryptoService.maskSecretValue(plainKey)
            : undefined,
          usingPlatformFallback: !plainKey && hasPlatformKey,
        };
      },
    );

    return {
      tenantId,
      enabled: Boolean(doc.enabled),
      activeProvider: doc.active_provider || AiProviderId.GEMINI,
      monthlyTokenLimit: Number(doc.monthly_token_limit || 500_000),
      rateLimitPerMinute: Number(doc.rate_limit_per_minute || 30),
      providers,
      descriptors,
    };
  }

  async upsertConfig(
    tenantId: string,
    input: UpdateAiConfigInput,
  ): Promise<AdminAiConfigView> {
    const existingDoc = await this.aiRepository.findConfigByTenant(tenantId);
    const prevByProvider = new Map<AiProviderId, StoredAiProviderEntry>(
      (existingDoc?.providers || []).map((p) => [p.provider, p]),
    );

    const nextProviders: StoredAiProviderEntry[] = input.providers.map(
      (entry) => {
        this.registry.getAdapter(entry.provider);
        const previous = prevByProvider.get(entry.provider);

        if (entry.baseUrl) {
          assertSafeGatewayUrl(entry.baseUrl);
        }

        let encryptedApiKey = previous?.encrypted_api_key;
        if (entry.clearApiKey) {
          encryptedApiKey = undefined;
        } else if (
          entry.apiKey &&
          !this.cryptoService.isMaskedValue(entry.apiKey)
        ) {
          encryptedApiKey = this.cryptoService.encryptString(
            entry.apiKey.trim(),
          );
        }

        return {
          provider: entry.provider,
          display_label: entry.displayLabel,
          model: entry.model,
          embedding_model: entry.embeddingModel,
          base_url: entry.baseUrl,
          enabled: entry.enabled,
          encrypted_api_key: encryptedApiKey,
        };
      },
    );

    await this.aiRepository.upsertConfig(tenantId, {
      enabled: input.enabled,
      active_provider: input.activeProvider,
      monthly_token_limit: input.monthlyTokenLimit,
      rate_limit_per_minute: input.rateLimitPerMinute,
      providers: nextProviders,
    });

    await this.cacheService.del(this.cacheKey(tenantId));
    return this.getAdminConfig(tenantId);
  }
}
