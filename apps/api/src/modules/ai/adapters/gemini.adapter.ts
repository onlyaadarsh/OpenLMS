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

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

@Injectable()
export class GeminiAdapter implements AiProviderAdapter {
  readonly providerId = AiProviderId.GEMINI;

  readonly descriptor: AiProviderDescriptor = {
    providerId: AiProviderId.GEMINI,
    name: 'Google Gemini',
    description:
      'Gemini Flash & Pro models with native JSON output and text embeddings.',
    defaultModel: 'gemini-2.5-flash',
    defaultEmbeddingModel: 'text-embedding-004',
    supportsEmbeddings: true,
    supportsCustomBaseUrl: false,
  };

  private buildPayload(req: AiTextRequest, jsonMode = false) {
    const contents = [
      ...(req.messages || [])
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      { role: 'user', parts: [{ text: req.prompt }] },
    ];

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: req.temperature ?? 0.4,
        maxOutputTokens: req.maxTokens ?? 2048,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };

    if (req.systemPrompt) {
      body.systemInstruction = { parts: [{ text: req.systemPrompt }] };
    }
    return body;
  }

  async generateText(
    req: AiTextRequest,
    jsonMode = false,
  ): Promise<AiTextResponse> {
    if (!req.apiKey) {
      throw new BadRequestException('Gemini API key is missing');
    }
    const model = req.model || this.descriptor.defaultModel;
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': req.apiKey,
        },
        body: JSON.stringify(this.buildPayload(req, jsonMode)),
      },
    );

    const data = (await response.json().catch(() => ({}))) as any;
    if (!response.ok) {
      throw new BadRequestException(
        data?.error?.message || `Gemini API returned HTTP ${response.status}`,
      );
    }

    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: any) => p.text || '')
        .join('') || '';
    const usageMeta = data?.usageMetadata || {};

    return {
      text,
      model,
      usage: {
        promptTokens: Number(usageMeta.promptTokenCount || 0),
        completionTokens: Number(usageMeta.candidatesTokenCount || 0),
        totalTokens: Number(usageMeta.totalTokenCount || 0),
      },
    };
  }

  async *streamText(req: AiTextRequest): AsyncIterable<string> {
    if (!req.apiKey) {
      throw new BadRequestException('Gemini API key is missing');
    }
    const model = req.model || this.descriptor.defaultModel;
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': req.apiKey,
        },
        body: JSON.stringify(this.buildPayload(req, false)),
      },
    );

    if (!response.ok || !response.body) {
      throw new BadRequestException(
        `Gemini stream returned HTTP ${response.status}`,
      );
    }

    const reader = response.body.getReader();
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
          const chunkText =
            parsed?.candidates?.[0]?.content?.parts
              ?.map((p: any) => p.text || '')
              .join('') || '';
          if (chunkText) yield chunkText;
        } catch {
          // ignore partial chunks
        }
      }
    }
  }

  async generateStructured<T>(
    req: AiStructuredRequest<T>,
  ): Promise<AiStructuredResponse<T>> {
    const res = await this.generateText(
      {
        ...req,
        systemPrompt: `${req.systemPrompt ? `${req.systemPrompt}\n\n` : ''}Respond with valid JSON only. Do not wrap in markdown or prose.`,
      },
      true,
    );

    return {
      data: extractAndValidateJson(res.text, req.schema),
      rawText: res.text,
      model: res.model,
      usage: res.usage,
    };
  }

  async embedTexts(req: AiEmbedRequest): Promise<AiEmbedResponse> {
    if (!req.apiKey) {
      throw new BadRequestException('Gemini API key is missing');
    }
    const model =
      req.model || this.descriptor.defaultEmbeddingModel || 'text-embedding-004';
    const fullModelPath = model.startsWith('models/')
      ? model
      : `models/${model}`;

    const response = await fetch(
      `${GEMINI_API_BASE}/${fullModelPath}:batchEmbedContents`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': req.apiKey,
        },
        body: JSON.stringify({
          requests: req.texts.map((text) => ({
            model: fullModelPath,
            content: { parts: [{ text }] },
          })),
        }),
      },
    );

    const data = (await response.json().catch(() => ({}))) as any;
    if (!response.ok) {
      throw new BadRequestException(
        data?.error?.message ||
          `Gemini embeddings returned HTTP ${response.status}`,
      );
    }

    const vectors: number[][] = Array.isArray(data?.embeddings)
      ? data.embeddings.map((e: any) => e.values || [])
      : [];

    return {
      vectors,
      model,
      totalTokens: Math.ceil(
        req.texts.reduce((sum, t) => sum + t.length / 4, 0),
      ),
    };
  }
}
