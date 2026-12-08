import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { AiOperationType, AiProviderId } from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { CredentialEncryptionService } from 'src/modules/payment/security/credential-encryption.service';
import { TenantRepository } from 'src/modules/tenant/repository/tenant.repository';
import { AiProviderRegistry } from '../adapters/ai-provider.registry';
import { AiRepository } from '../repository/ai.repository';
import { AiConfigService } from './ai-config.service';

export interface ResolvedAiExecutionConfig {
  provider: AiProviderId;
  model: string;
  embeddingModel?: string;
  baseUrl?: string;
  apiKey: string;
}

@Injectable()
export class AiQuotaService {
  constructor(
    private readonly aiConfigService: AiConfigService,
    private readonly aiRepository: AiRepository,
    private readonly tenantRepository: TenantRepository,
    private readonly registry: AiProviderRegistry,
    private readonly cryptoService: CredentialEncryptionService,
    private readonly cacheService: CacheService,
  ) {}

  private monthStartUtc(): Date {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  }

  private monthCacheKey(tenantId: string): string {
    const now = new Date();
    const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    return `ai:tokens:${tenantId}:${ym}`;
  }

  async getMonthlyTokensUsed(tenantId: string): Promise<number> {
    const val = await this.cacheService.getOrSet<number>(
      this.monthCacheKey(tenantId),
      60,
      () =>
        this.aiRepository.sumMonthlyTokensByTenant(
          tenantId,
          this.monthStartUtc(),
        ),
    );
    return Number(val || 0);
  }

  async assertAllowedAndResolve(
    tenantId: string,
    providerOverride?: AiProviderId,
    options?: { bypassEnabledCheck?: boolean },
  ): Promise<ResolvedAiExecutionConfig> {
    const [config, tenant] = await Promise.all([
      this.aiConfigService.getStoredConfigCached(tenantId),
      this.tenantRepository.findByIdLean(tenantId),
    ]);

    if (!options?.bypassEnabledCheck) {
      const enabledByAiConfig = config ? Boolean(config.enabled) : false;
      const enabledByTenantSettings = Boolean(tenant?.settings?.enableAi);
      const isEnabled = config ? enabledByAiConfig : enabledByTenantSettings;

      if (!isEnabled) {
        throw new ForbiddenException(
          'AI Copilot is disabled for this workspace. Enable it in Studio → AI Copilot & Keys.',
        );
      }
    }

    const monthlyLimit = Number(config?.monthly_token_limit || 500_000);
    const rateLimit = Number(config?.rate_limit_per_minute || 30);

    const minuteBucket = Math.floor(Date.now() / 60_000);
    const rateCount = await this.cacheService.incrementCounter(
      `ai:rate:${tenantId}:${minuteBucket}`,
      65,
    );
    if (rateCount > rateLimit) {
      throw new HttpException(
        `AI rate limit exceeded (${rateLimit} requests/minute). Please retry shortly.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const usedTokens = await this.getMonthlyTokensUsed(tenantId);
    if (usedTokens >= monthlyLimit) {
      throw new ForbiddenException(
        `Monthly AI token quota exhausted (${usedTokens.toLocaleString()} / ${monthlyLimit.toLocaleString()} tokens).`,
      );
    }

    const targetProvider =
      providerOverride || config?.active_provider || AiProviderId.GEMINI;
    const adapter = this.registry.getAdapter(targetProvider);
    const storedEntry = (config?.providers || []).find(
      (p) => p.provider === targetProvider,
    );

    const decryptedKey = storedEntry?.encrypted_api_key
      ? this.cryptoService.decryptString(storedEntry.encrypted_api_key)
      : '';
    const apiKey =
      decryptedKey ||
      this.aiConfigService.getPlatformFallbackKey(targetProvider) ||
      '';

    if (!apiKey && targetProvider !== AiProviderId.OPENAI_COMPATIBLE) {
      throw new BadRequestException(
        `No API key configured for ${adapter.descriptor.name}. Add a tenant BYOK key in Studio → AI Copilot & Keys.`,
      );
    }

    return {
      provider: targetProvider,
      model: storedEntry?.model || adapter.descriptor.defaultModel,
      embeddingModel:
        storedEntry?.embedding_model ||
        adapter.descriptor.defaultEmbeddingModel,
      baseUrl: storedEntry?.base_url,
      apiKey,
    };
  }

  async recordUsage(params: {
    tenantId: string;
    userId: string;
    provider: AiProviderId;
    model: string;
    operation: AiOperationType;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    latencyMs: number;
    status: 'success' | 'error';
    errorMessage?: string;
  }) {
    await this.aiRepository.createUsageLog({
      tenant_id: new Types.ObjectId(params.tenantId),
      user_id: new Types.ObjectId(params.userId),
      provider: params.provider,
      model: params.model,
      operation: params.operation,
      prompt_tokens: params.promptTokens,
      completion_tokens: params.completionTokens,
      total_tokens: params.totalTokens,
      latency_ms: params.latencyMs,
      status: params.status,
      error_message: params.errorMessage,
    });

    await this.cacheService.del(this.monthCacheKey(params.tenantId));
  }
}
