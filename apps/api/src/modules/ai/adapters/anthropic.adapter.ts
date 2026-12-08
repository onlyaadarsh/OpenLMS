import { BadRequestException, Injectable } from '@nestjs/common';
import { AiProviderDescriptor, AiProviderId } from '@openlms/types';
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

const ANTHROPIC_API_BASE = 'https://api.anthropic.com/v1';

@Injectable()
export class AnthropicAdapter implements AiProviderAdapter {
  readonly providerId = AiProviderId.ANTHROPIC;

  readonly descriptor: AiProviderDescriptor = {
    providerId: AiProviderId.ANTHROPIC,
    name: 'Anthropic Claude',
    description:
      'Claude Haiku & Sonnet models for high-accuracy curriculum drafting and tutoring.',
    defaultModel: 'claude-3-5-haiku-latest',
    supportsEmbeddings: false,
    supportsCustomBaseUrl: false,
  };

  private buildBody(req: AiTextRequest, stream = false) {
    const messages = [
      ...(req.messages || [])
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content,
        })),
      { role: 'user', content: req.prompt },
    ];

    const body: Record<string, unknown> = {
      model: req.model || this.descriptor.defaultModel,
      max_tokens: req.maxTokens ?? 2048,
      temperature: req.temperature ?? 0.4,
      messages,
      stream,
    };

    if (req.systemPrompt) {
      body.system = req.systemPrompt;
    }
    return body;
  }

  async generateText(req: AiTextRequest): Promise<AiTextResponse> {
    if (!req.apiKey) {
      throw new BadRequestException('Anthropic API key is missing');
    }
    const model = req.model || this.descriptor.defaultModel;

    const res = await fetch(`${ANTHROPIC_API_BASE}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': req.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(this.buildBody(req, false)),
    });

    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      throw new BadRequestException(
        data?.error?.message || `Anthropic API returned HTTP ${res.status}`,
      );
    }

    const text = Array.isArray(data?.content)
      ? data.content
          .filter((b: any) => b.type === 'text')
          .map((b: any) => b.text || '')
          .join('')
      : '';

    const promptTokens = Number(data?.usage?.input_tokens || 0);
    const completionTokens = Number(data?.usage?.output_tokens || 0);

    return {
      text,
      model,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
    };
  }

  async *streamText(req: AiTextRequest): AsyncIterable<string> {
    if (!req.apiKey) {
      throw new BadRequestException('Anthropic API key is missing');
    }

    const res = await fetch(`${ANTHROPIC_API_BASE}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': req.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(this.buildBody(req, true)),
    });

    if (!res.ok || !res.body) {
      throw new BadRequestException(
        `Anthropic stream returned HTTP ${res.status}`,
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
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          if (
            parsed?.type === 'content_block_delta' &&
            parsed?.delta?.text
          ) {
            yield parsed.delta.text;
          }
        } catch {
          // ignore partial chunks
        }
      }
    }
  }

  async generateStructured<T>(
    req: AiStructuredRequest<T>,
  ): Promise<AiStructuredResponse<T>> {
    const res = await this.generateText({
      ...req,
      systemPrompt: `${req.systemPrompt ? `${req.systemPrompt}\n\n` : ''}Respond strictly with a single valid JSON object without markdown fences or explanation.`,
    });

    return {
      data: extractAndValidateJson(res.text, req.schema),
      rawText: res.text,
      model: res.model,
      usage: res.usage,
    };
  }

  async embedTexts(_req: AiEmbedRequest): Promise<AiEmbedResponse> {
    throw new BadRequestException(
      'Anthropic does not provide an embeddings endpoint; configure Gemini, OpenAI, or an OpenAI-compatible provider for RAG embeddings.',
    );
  }
}
