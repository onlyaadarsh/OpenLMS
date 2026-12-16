import { BadRequestException, Injectable, Logger } from '@nestjs/common';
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
  stripThinkingTags,
} from './ai-provider.interface';

const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';

abstract class BaseOpenAiCompatibleAdapter implements AiProviderAdapter {
  abstract readonly providerId: AiProviderId;
  abstract readonly descriptor: AiProviderDescriptor;
  protected readonly defaultBaseUrl: string = OPENAI_DEFAULT_BASE_URL;
  protected readonly logger = new Logger(BaseOpenAiCompatibleAdapter.name);

  private extractMessageText(rawContent: unknown): string {
    if (typeof rawContent === 'string') {
      return rawContent;
    }
    if (Array.isArray(rawContent)) {
      return rawContent
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as any).text === 'string') {
            return (part as any).text;
          }
          return '';
        })
        .join('');
    }
    return '';
  }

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

    const endpointUrl = `${baseUrl}/chat/completions`;
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    const contentType = res.headers?.get?.('content-type') || '';
    const rawResponseText =
      typeof (res as any).text === 'function' ? await res.text() : '';
    let data: any = {};
    let sseText = '';
    if (rawResponseText) {
      try {
        data = JSON.parse(rawResponseText);
      } catch {
        if (rawResponseText.includes('data:')) {
          for (const line of rawResponseText.split('\n')) {
            if (!line.startsWith('data:')) continue;
            const chunk = line.slice(5).trim();
            if (!chunk || chunk === '[DONE]') continue;
            try {
              const parsed = JSON.parse(chunk);
              const delta = parsed?.choices?.[0]?.delta?.content;
              if (typeof delta === 'string') sseText += delta;
              if (parsed?.usage) data.usage = parsed.usage;
            } catch {
              // ignore non-JSON SSE line
            }
          }
        }
      }
    } else if (typeof (res as any).json === 'function') {
      data = await res.json().catch(() => ({}));
    }

    const upstreamErrorMsg =
      data?.error?.message ||
      (typeof data?.error === 'string' ? data.error : undefined) ||
      data?.message ||
      data?.detail;

    if (!res.ok || upstreamErrorMsg) {
      const errorMsg = String(
        upstreamErrorMsg ||
          (rawResponseText ? rawResponseText.slice(0, 200) : '') ||
          `OpenAI API returned HTTP ${res.status}`,
      );
      if (
        jsonObjectMode &&
        res.status === 400 &&
        /response_format|json_object|json_schema/i.test(errorMsg)
      ) {
        return this.generateText(req, false);
      }
      throw new BadRequestException(errorMsg);
    }

    const choice = data?.choices?.[0];
    const rawContent =
      sseText || this.extractMessageText(choice?.message?.content);
    const reasoningText =
      typeof choice?.message?.reasoning_content === 'string'
        ? choice.message.reasoning_content
        : typeof choice?.message?.reasoning === 'string'
          ? choice.message.reasoning
          : '';
    const cleaned = stripThinkingTags(rawContent);
    if (!cleaned) {
      const bodyPreview = rawResponseText
        ? rawResponseText.slice(0, 240)
        : JSON.stringify(data || {}).slice(0, 240);
      this.logger.warn(
        `Empty final AI content from ${this.providerId}/${model} (${endpointUrl}, HTTP ${res.status}, content-type=${contentType || 'none'}): finish_reason=${String(choice?.finish_reason || 'unknown')} hasReasoning=${Boolean(reasoningText)} bodyPreview=${JSON.stringify(bodyPreview)}`,
      );
      if (reasoningText || rawContent.trim()) {
        throw new BadRequestException(
          'AI model returned only reasoning without a final answer; increase maxTokens or use a non-thinking prompt.',
        );
      }
      if (!choice) {
        throw new BadRequestException(
          `AI endpoint (${endpointUrl}) returned unexpected HTTP ${res.status} (${contentType || 'unknown content-type'}): ${bodyPreview || 'empty body'}`,
        );
      }
      throw new BadRequestException(
        `AI provider (${model}) returned empty content (finish_reason: ${String(choice?.finish_reason || 'unknown')}).`,
      );
    }
    const text = cleaned;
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
      {
        ...req,
        systemPrompt,
        maxTokens: req.maxTokens ?? 4096,
      },
      this.providerId === AiProviderId.OPENAI ||
        this.providerId === AiProviderId.XAI ||
        this.providerId === AiProviderId.OPENAI_COMPATIBLE,
    );

    try {
      return {
        data: extractAndValidateJson(res.text, req.schema),
        rawText: res.text,
        model: res.model,
        usage: res.usage,
      };
    } catch (err) {
      this.logger.warn(
        `Structured JSON parse failed for ${this.providerId}/${res.model}: preview=${JSON.stringify(res.text.slice(0, 200))}`,
      );
      throw err;
    }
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
