import { BadRequestException, Injectable } from '@nestjs/common';
import { AiProviderDescriptor, AiProviderId } from '@openlms/types';
import { AiProviderAdapter } from './ai-provider.interface';
import { AnthropicAdapter } from './anthropic.adapter';
import { GeminiAdapter } from './gemini.adapter';
import {
  OpenAiAdapter,
  OpenAiCompatibleAdapter,
  XaiAdapter,
} from './openai.adapter';

@Injectable()
export class AiProviderRegistry {
  private readonly adapters = new Map<AiProviderId, AiProviderAdapter>();

  constructor(
    geminiAdapter: GeminiAdapter,
    openAiAdapter: OpenAiAdapter,
    anthropicAdapter: AnthropicAdapter,
    xaiAdapter: XaiAdapter,
    openAiCompatibleAdapter: OpenAiCompatibleAdapter,
  ) {
    this.register(geminiAdapter);
    this.register(openAiAdapter);
    this.register(anthropicAdapter);
    this.register(xaiAdapter);
    this.register(openAiCompatibleAdapter);
  }

  register(adapter: AiProviderAdapter): void {
    this.adapters.set(adapter.providerId, adapter);
  }

  getAdapter(providerId: AiProviderId): AiProviderAdapter {
    const adapter = this.adapters.get(providerId);
    if (!adapter) {
      throw new BadRequestException(`Unsupported AI provider: ${providerId}`);
    }
    return adapter;
  }

  listDescriptors(): AiProviderDescriptor[] {
    return Array.from(this.adapters.values()).map((a) => a.descriptor);
  }
}
