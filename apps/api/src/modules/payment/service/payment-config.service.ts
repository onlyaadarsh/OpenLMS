import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import {
  CheckoutSettings,
  PaymentEnvironment,
  PaymentGatewayDescriptor,
  PaymentProviderId,
  PaymentRoutingMode,
  UpdatePaymentGatewayConfigInput,
} from '@openlms/types';
import { CacheService } from 'src/modules/cache/cache.service';
import { TenantService } from 'src/modules/tenant/tenant.service';
import { GatewayExecutionContext } from '../adapters/payment-gateway.interface';
import { PaymentGatewayRegistry } from '../adapters/payment-gateway.registry';
import { PaymentRepository } from '../repository/payment.repository';
import { StoredGatewayEntry } from '../schemas/payment-gateway-config.schema';
import { CredentialEncryptionService } from '../security/credential-encryption.service';
import { assertSafeGatewayUrl } from '../security/ssrf-guard';

const CONFIG_TTL_SECONDS = 300;

export interface SanitizedGatewayEntry {
  provider: string;
  displayLabel: string;
  enabled: boolean;
  mode: PaymentEnvironment;
  priority: number;
  supportedCurrencies: string[];
  protocolConfig?: StoredGatewayEntry['protocol_config'];
  maskedCredentialsTest: Record<string, string>;
  maskedCredentialsLive: Record<string, string>;
  hasWebhookSecret: boolean;
}

export interface AdminPaymentConfigView {
  tenantId: string;
  routingMode: PaymentRoutingMode;
  defaultCurrency: string;
  checkoutSettings: CheckoutSettings;
  gateways: SanitizedGatewayEntry[];
  descriptors: PaymentGatewayDescriptor[];
}

export interface PublicCheckoutOptionsView {
  routingMode: PaymentRoutingMode;
  defaultCurrency: string;
  checkoutSettings: CheckoutSettings;
  gateways: Array<{
    provider: string;
    displayLabel: string;
    mode: PaymentEnvironment;
    priority: number;
    supportedCurrencies: string[];
  }>;
  recommendedProvider: string | null;
}

@Injectable()
export class PaymentConfigService {
  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly registry: PaymentGatewayRegistry,
    private readonly cryptoService: CredentialEncryptionService,
    private readonly cacheService: CacheService,
    @Optional()
    @Inject(forwardRef(() => TenantService))
    private readonly tenantService?: TenantService,
  ) {}

  private cacheKey(tenantId: string): string {
    return `payment:config:${tenantId}`;
  }

  private defaultCheckoutSettings(): CheckoutSettings {
    return {
      collectBillingAddress: false,
      collectTaxId: false,
      invoicePrefix: 'INV',
      taxRatePercent: 0,
    };
  }

  async getStoredConfigCached(tenantId: string) {
    return this.cacheService.getOrSet(
      this.cacheKey(tenantId),
      CONFIG_TTL_SECONDS,
      () => this.paymentRepository.findConfigByTenant(tenantId),
    );
  }

  async getAdminConfig(tenantId: string): Promise<AdminPaymentConfigView> {
    const doc = await this.getStoredConfigCached(tenantId);
    const descriptors = this.registry.listDescriptors();

    if (!doc) {
      return {
        tenantId,
        routingMode: PaymentRoutingMode.LEARNER_CHOICE,
        defaultCurrency: 'USD',
        checkoutSettings: this.defaultCheckoutSettings(),
        gateways: [],
        descriptors,
      };
    }

    const gateways: SanitizedGatewayEntry[] = (doc.gateways || []).map((entry) => {
      const adapter = this.tryGetDescriptor(entry.provider);
      const schema = adapter?.credentialSchema ?? [];
      const testPlain = this.cryptoService.decryptRecord(
        entry.encrypted_credentials_test,
      );
      const livePlain = this.cryptoService.decryptRecord(
        entry.encrypted_credentials_live,
      );

      return {
        provider: entry.provider,
        displayLabel: entry.display_label,
        enabled: entry.enabled,
        mode: entry.mode,
        priority: entry.priority,
        supportedCurrencies: entry.supported_currencies || ['USD'],
        protocolConfig: entry.protocol_config,
        maskedCredentialsTest: this.cryptoService.maskCredentialsForDisplay(
          testPlain,
          schema,
        ),
        maskedCredentialsLive: this.cryptoService.maskCredentialsForDisplay(
          livePlain,
          schema,
        ),
        hasWebhookSecret: Boolean(entry.webhook_secret_encrypted),
      };
    });

    return {
      tenantId,
      routingMode: doc.routing_mode,
      defaultCurrency: doc.default_currency || 'USD',
      checkoutSettings: {
        ...this.defaultCheckoutSettings(),
        ...(doc.checkout_settings || {}),
      },
      gateways,
      descriptors,
    };
  }

  private tryGetDescriptor(provider: string) {
    try {
      return this.registry.getAdapter(provider).descriptor;
    } catch {
      return null;
    }
  }

  private mergeCredentialUpdates(
    existingEncrypted: string | undefined,
    incoming: Record<string, string> | undefined,
    clearFlag: boolean | undefined,
  ): string | undefined {
    if (clearFlag) {
      return undefined;
    }
    if (!incoming) {
      return existingEncrypted;
    }

    const previous = this.cryptoService.decryptRecord(existingEncrypted);
    const merged: Record<string, string> = { ...previous };

    for (const [key, rawValue] of Object.entries(incoming)) {
      const value = (rawValue ?? '').trim();
      if (!value) {
        continue;
      }
      if (this.cryptoService.isMaskedValue(value)) {
        // Keep previously stored encrypted secret untouched
        continue;
      }
      merged[key] = value;
    }

    if (Object.keys(merged).length === 0) {
      return undefined;
    }
    return this.cryptoService.encryptRecord(merged);
  }

  async upsertConfig(
    tenantId: string,
    input: UpdatePaymentGatewayConfigInput,
  ): Promise<AdminPaymentConfigView> {
    if (this.tenantService?.isSaasPlansEnabled()) {
      const details = await this.tenantService.getTenantDetails(tenantId);
      if (details?.entitlements?.paymentGateways === false) {
        throw new ForbiddenException({
          message:
            'Payment gateways and checkout routing are available on Starter, Pro, and Scale plans. Upgrade your plan to accept course payments.',
          code: 'PLAN_LIMIT_REACHED',
          limitType: 'payment_gateways',
          plan: details.plan,
        });
      }
    }

    const existingDoc = await this.paymentRepository.findConfigByTenant(tenantId);
    const existingByProvider = new Map<string, StoredGatewayEntry>(
      (existingDoc?.gateways || []).map((g) => [g.provider.toLowerCase(), g]),
    );

    const nextGateways: StoredGatewayEntry[] = input.gateways.map((entry) => {
      const adapter = this.registry.getAdapter(entry.provider);
      const providerKey = adapter.providerId.toLowerCase();
      const previous = existingByProvider.get(providerKey);

      if (providerKey === PaymentProviderId.EPAY) {
        if (entry.enabled && !entry.protocolConfig) {
          throw new BadRequestException(
            'ePay requires protocolConfig URLs and signature settings when enabled',
          );
        }
        if (entry.protocolConfig?.checkoutUrlTest) {
          assertSafeGatewayUrl(entry.protocolConfig.checkoutUrlTest);
        }
        if (entry.protocolConfig?.checkoutUrlLive) {
          assertSafeGatewayUrl(entry.protocolConfig.checkoutUrlLive);
        }
        if (entry.protocolConfig?.statusQueryUrl) {
          assertSafeGatewayUrl(entry.protocolConfig.statusQueryUrl);
        }
      }

      const encryptedTest = this.mergeCredentialUpdates(
        previous?.encrypted_credentials_test,
        entry.credentialsTest,
        entry.clearCredentialsTest,
      );
      const encryptedLive = this.mergeCredentialUpdates(
        previous?.encrypted_credentials_live,
        entry.credentialsLive,
        entry.clearCredentialsLive,
      );

      let webhookSecretEncrypted = previous?.webhook_secret_encrypted;
      if (entry.clearWebhookSecret) {
        webhookSecretEncrypted = undefined;
      } else if (
        entry.webhookSecret &&
        !this.cryptoService.isMaskedValue(entry.webhookSecret.trim())
      ) {
        webhookSecretEncrypted = this.cryptoService.encryptString(
          entry.webhookSecret.trim(),
        );
      }

      return {
        provider: adapter.providerId,
        display_label: entry.displayLabel,
        enabled: entry.enabled,
        mode: entry.mode,
        priority: entry.priority,
        supported_currencies: entry.supportedCurrencies.map((c) => c.toUpperCase()),
        protocol_config: entry.protocolConfig,
        encrypted_credentials_test: encryptedTest,
        encrypted_credentials_live: encryptedLive,
        webhook_secret_encrypted: webhookSecretEncrypted,
      };
    });

    await this.paymentRepository.upsertConfig(tenantId, {
      routing_mode: input.routingMode,
      default_currency: input.defaultCurrency.toUpperCase(),
      checkout_settings: input.checkoutSettings,
      gateways: nextGateways,
    });

    await this.cacheService.del(this.cacheKey(tenantId));
    return this.getAdminConfig(tenantId);
  }

  async resolveGatewayContext(
    tenantId: string,
    provider: string,
    options?: {
      modeOverride?: PaymentEnvironment;
      allowDisabled?: boolean;
    },
  ): Promise<{
    entry: StoredGatewayEntry;
    context: GatewayExecutionContext;
  }> {
    const doc = await this.getStoredConfigCached(tenantId);
    const entry = (doc?.gateways || []).find(
      (g) => g.provider.toLowerCase() === provider.toLowerCase(),
    );

    if (!entry) {
      throw new BadRequestException(
        `Payment gateway "${provider}" is not configured for this tenant`,
      );
    }

    if (!options?.allowDisabled && !entry.enabled) {
      throw new BadRequestException(
        `Payment gateway "${provider}" is currently disabled`,
      );
    }

    const mode = options?.modeOverride || entry.mode || PaymentEnvironment.TEST;
    const encryptedCredentials =
      mode === PaymentEnvironment.LIVE
        ? entry.encrypted_credentials_live
        : entry.encrypted_credentials_test;

    const credentials = this.cryptoService.decryptRecord(encryptedCredentials);
    const webhookSecret = entry.webhook_secret_encrypted
      ? this.cryptoService.decryptString(entry.webhook_secret_encrypted)
      : undefined;

    return {
      entry,
      context: {
        tenantId,
        mode,
        credentials,
        webhookSecret,
        protocolConfig: entry.protocol_config,
      },
    };
  }

  async getPublicCheckoutOptions(
    tenantId: string,
    currency?: string,
  ): Promise<PublicCheckoutOptionsView> {
    const doc = await this.getStoredConfigCached(tenantId);
    const defaultCurrency = (doc?.default_currency || 'USD').toUpperCase();
    const targetCurrency = (currency || defaultCurrency).toUpperCase();
    const routingMode = doc?.routing_mode || PaymentRoutingMode.LEARNER_CHOICE;
    const checkoutSettings: CheckoutSettings = {
      ...this.defaultCheckoutSettings(),
      ...(doc?.checkout_settings || {}),
    };

    const enabled = (doc?.gateways || [])
      .filter((g) => g.enabled)
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));

    const matchingCurrency = enabled.filter(
      (g) =>
        !g.supported_currencies?.length ||
        g.supported_currencies.includes(targetCurrency),
    );

    const candidatePool = matchingCurrency.length > 0 ? matchingCurrency : enabled;
    const recommendedProvider = candidatePool[0]?.provider ?? null;

    const visibleGateways =
      routingMode === PaymentRoutingMode.LEARNER_CHOICE
        ? candidatePool
        : candidatePool.slice(0, 1);

    return {
      routingMode,
      defaultCurrency,
      checkoutSettings,
      gateways: visibleGateways.map((g) => ({
        provider: g.provider,
        displayLabel: g.display_label,
        mode: g.mode,
        priority: g.priority,
        supportedCurrencies: g.supported_currencies || ['USD'],
      })),
      recommendedProvider,
    };
  }

  async testGatewayConnection(
    tenantId: string,
    provider: string,
    mode: PaymentEnvironment,
  ) {
    const adapter = this.registry.getAdapter(provider);
    const { context } = await this.resolveGatewayContext(tenantId, provider, {
      modeOverride: mode,
      allowDisabled: true,
    });
    return adapter.testConnection(context);
  }
}
