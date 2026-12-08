import { BadRequestException, Injectable } from '@nestjs/common';
import { AiProviderDescriptor, AiProviderId } from '@openlms/types';
import { assertSafeGatewayUrl } from 'src/modules/payment/security/ssrf-guard';
import {
  AiEmbedRequest,
  AiEmbedResponse,
  AiProviderAdapter,
  AiStructuredRequest,
  AiStructuredResponse,
  AiTextRequest,
  AiTextResponse,
  extractAndValidateJson,
} from './ai-provider.interface';

const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';

abstract class BaseOpenAiCompatibleAdapter implements AiProviderAdapter {
  abstract readonly providerId: AiProviderId;
  abstract readonly descriptor: AiProviderDescriptor;
  protected readonly defaultBaseUrl: string = OPENAI_DEFAULT_BASE_URL;

  protected resolveBaseUrl(reqBaseUrl?: string): string {
    const raw = (reqBaseUrl || this.defaultBaseUrl).replace(/\/$/, '');
    if (raw !== this.defaultBaseUrl) {
      assertSafeGatewayUrl(raw);
    }
    return raw;
  }

  private buildMessages(req: AiTextRequest) {
    const messages: Array<{ role: string; content: string }> = [];
    if (req.systemPrompt) {
      messages.push({ role: 'system', content: req.systemPrompt });
    }
    if (req.messages?.length) {
      for (const m of req.messages) {
        messages.push({ role: m.role, content: m.content });
      }
    }
    messages.push({ role: 'user', content: req.prompt });
    return messages;
  }

  async generateText(
    req: AiTextRequest,
    jsonObjectMode = false,
  ): Promise<AiTextResponse> {
    const baseUrl = this.resolveBaseUrl(req.baseUrl);
    const model = req.model || this.descriptor.defaultModel;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (req.apiKey) {
      headers.Authorization = `Bearer ${req.apiKey}`;
    }

    const body: Record<string, unknown> = {
      model,
      messages: this.buildMessages(req),
      temperature: req.temperature ?? 0.4,
      max_tokens: req.maxTokens ?? 2048,
    };
    if (jsonObjectMode) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      throw new BadRequestException(
        data?.error?.message || `OpenAI API returned HTTP ${res.status}`,
      );
    }

    const text = data?.choices?.[0]?.message?.content || '';
    const usage = data?.usage || {};

    return {
      text,
      model,
      usage: {
        promptTokens: Number(usage.prompt_tokens || 0),
        completionTokens: Number(usage.completion_tokens || 0),
        totalTokens: Number(
          usage.total_tokens ||
            Number(usage.prompt_tokens || 0) +
              Number(usage.completion_tokens || 0),
        ),
      },
    };
  }

  async *streamText(req: AiTextRequest): AsyncIterable<string> {
    const baseUrl = this.resolveBaseUrl(req.baseUrl);
    const model = req.model || this.descriptor.defaultModel;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (req.apiKey) {
      headers.Authorization = `Bearer ${req.apiKey}`;
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: this.buildMessages(req),
        temperature: req.temperature ?? 0.4,
        max_tokens: req.maxTokens ?? 2048,
        stream: true,
      }),
    });

    if (!res.ok || !res.body) {
      throw new BadRequestException(
        `OpenAI stream returned HTTP ${res.status}`,
      );
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        try {
          const parsed = JSON.parse(raw);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // ignore partial chunks
        }
      }
    }
  }

  async generateStructured<T>(
    req: AiStructuredRequest<T>,
  ): Promise<AiStructuredResponse<T>> {
    const systemPrompt = `${req.systemPrompt ? `${req.systemPrompt}\n\n` : ''}Respond strictly with a single valid JSON object.`;
    const res = await this.generateText(
      { ...req, systemPrompt },
      this.providerId === AiProviderId.OPENAI ||
        this.providerId === AiProviderId.XAI,
    );

    return {
      data: extractAndValidateJson(res.text, req.schema),
      rawText: res.text,
      model: res.model,
      usage: res.usage,
    };
  }

  async embedTexts(req: AiEmbedRequest): Promise<AiEmbedResponse> {
    if (!this.descriptor.supportsEmbeddings) {
      throw new BadRequestException(
        `${this.descriptor.name} does not support embeddings API; configure Gemini or OpenAI for RAG indexing`,
      );
    }
    const baseUrl = this.resolveBaseUrl(req.baseUrl);
    const model =
      req.model || this.descriptor.defaultEmbeddingModel || 'text-embedding-3-small';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (req.apiKey) {
      headers.Authorization = `Bearer ${req.apiKey}`;
    }

    const res = await fetch(`${baseUrl}/embeddings`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, input: req.texts }),
    });

    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      throw new BadRequestException(
        data?.error?.message || `Embeddings returned HTTP ${res.status}`,
      );
    }

    const vectors: number[][] = Array.isArray(data?.data)
      ? data.data.map((d: any) => d.embedding || [])
      : [];

    return {
      vectors,
      model,
      totalTokens: Number(data?.usage?.total_tokens || 0),
    };
  }
}

@Injectable()
export class OpenAiAdapter extends BaseOpenAiCompatibleAdapter {
  readonly providerId = AiProviderId.OPENAI;

  readonly descriptor: AiProviderDescriptor = {
    providerId: AiProviderId.OPENAI,
    name: 'OpenAI',
    description:
      'GPT-4o / GPT-4.1 chat models with JSON mode and embeddings.',
    defaultModel: 'gpt-4o-mini',
    defaultEmbeddingModel: 'text-embedding-3-small',
    supportsEmbeddings: true,
    supportsCustomBaseUrl: true,
  };
}

@Injectable()
export class XaiAdapter extends BaseOpenAiCompatibleAdapter {
  readonly providerId = AiProviderId.XAI;
  protected override readonly defaultBaseUrl = 'https://api.x.ai/v1';

  readonly descriptor: AiProviderDescriptor = {
    providerId: AiProviderId.XAI,
    name: 'xAI (Grok)',
    description:
      'Grok-3 and Grok-2 chat models with JSON structured outputs via api.x.ai.',
    defaultModel: 'grok-3-mini',
    supportsEmbeddings: false,
    supportsCustomBaseUrl: true,
  };
}

@Injectable()
export class OpenAiCompatibleAdapter extends BaseOpenAiCompatibleAdapter {
  readonly providerId = AiProviderId.OPENAI_COMPATIBLE;

  readonly descriptor: AiProviderDescriptor = {
    providerId: AiProviderId.OPENAI_COMPATIBLE,
    name: 'OpenAI-Compatible (Ollama / vLLM / Groq)',
    description:
      'Self-hosted Ollama, vLLM, LM Studio, or any OpenAI-compatible inference API.',
    defaultModel: 'llama3.2',
    defaultEmbeddingModel: 'nomic-embed-text',
    supportsEmbeddings: true,
    supportsCustomBaseUrl: true,
  };

  protected override resolveBaseUrl(reqBaseUrl?: string): string {
    if (!reqBaseUrl) {
      throw new BadRequestException(
        'OpenAI-compatible provider requires a configured baseUrl (for example http://localhost:11434/v1)',
      );
    }
    return super.resolveBaseUrl(reqBaseUrl);
  }
}
