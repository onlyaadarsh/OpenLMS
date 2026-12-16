import { BadRequestException } from '@nestjs/common';
import type { z } from 'zod';
import { AiProviderDescriptor, AiProviderId } from '@openlms/types';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AiTextRequest {
  systemPrompt?: string;
  prompt: string;
  messages?: AiChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  apiKey: string;
  baseUrl?: string;
}

export interface AiTextResponse {
  text: string;
  model: string;
  usage: AiTokenUsage;
}

export interface AiStructuredRequest<T> extends AiTextRequest {
  schema: z.ZodType<T>;
}

export interface AiStructuredResponse<T> {
  data: T;
  rawText: string;
  model: string;
  usage: AiTokenUsage;
}

export interface AiEmbedRequest {
  texts: string[];
  model?: string;
  apiKey: string;
  baseUrl?: string;
}

export interface AiEmbedResponse {
  vectors: number[][];
  model: string;
  totalTokens: number;
}

export interface AiProviderAdapter {
  readonly providerId: AiProviderId;
  readonly descriptor: AiProviderDescriptor;
  generateText(req: AiTextRequest): Promise<AiTextResponse>;
  streamText(req: AiTextRequest): AsyncIterable<string>;
  generateStructured<T>(
    req: AiStructuredRequest<T>,
  ): Promise<AiStructuredResponse<T>>;
  embedTexts(req: AiEmbedRequest): Promise<AiEmbedResponse>;
}

export function stripThinkingTags(rawText: string): string {
  let text = String(rawText || '');
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  if (/<\/think>/i.test(text) && !/<think>/i.test(text)) {
    text = text.replace(/^[\s\S]*?<\/think>/i, '');
  }
  return text.trim();
}

export function extractAndValidateJson<T>(
  rawText: string,
  schema: z.ZodType<T>,
): T {
  const withoutThinking = stripThinkingTags(rawText);
  const fencedMatch = withoutThinking.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const cleaned = (fencedMatch ? fencedMatch[1] : withoutThinking)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const startBrace = cleaned.indexOf('{');
    const endBrace = cleaned.lastIndexOf('}');
    if (startBrace !== -1 && endBrace > startBrace) {
      try {
        parsed = JSON.parse(cleaned.slice(startBrace, endBrace + 1));
      } catch {
        throw new BadRequestException('AI provider returned invalid JSON output');
      }
    } else {
      throw new BadRequestException('AI provider returned non-JSON output');
    }
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new BadRequestException(
      `AI structured output failed schema validation: ${result.error.issues[0]?.message || 'invalid shape'}`,
    );
  }
  return result.data;
}
